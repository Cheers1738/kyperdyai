import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import { PrismaClient, StoryStatus } from "@prisma/client";
import { z } from "zod";
import crypto from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import fetch from "node-fetch";

const prisma = new PrismaClient();
const server = Fastify({ logger: true });

const env = {
  BOT_TOKEN: process.env.BOT_TOKEN || "",
  WEBAPP_URL: process.env.WEBAPP_URL || "",
  API_BASE_URL: process.env.API_BASE_URL || "",
  ADMIN_SECRET: process.env.ADMIN_SECRET || "",
  ADMIN_TELEGRAM_IDS: process.env.ADMIN_TELEGRAM_IDS || "",
  LLM_BASE_URL: process.env.LLM_BASE_URL || "https://api.deepseek.com",
  LLM_API_KEY: process.env.LLM_API_KEY || "",
  LLM_MODEL: process.env.LLM_MODEL || "deepseek-chat",
  JWT_SECRET: process.env.JWT_SECRET || "",
  STORAGE_DIR: process.env.STORAGE_DIR || "/data/storage",
  SQLITE_PATH: process.env.SQLITE_PATH || "/data/db.sqlite",
  TTS_BASE_URL: process.env.TTS_BASE_URL || "http://tts:8000",
  OUTPUT_AUDIO_FORMAT: process.env.OUTPUT_AUDIO_FORMAT || "mp3"
};

const jwtSchema = z.object({ userId: z.string() });

await server.register(cors, { origin: true, credentials: true });
await server.register(jwt, { secret: env.JWT_SECRET });
await server.register(rateLimit, { max: 1000, timeWindow: "1 minute" });

server.decorate("authenticate", async (request) => {
  await request.jwtVerify();
});

const authSchema = z.object({ initData: z.string() });

server.post("/api/auth/telegram", async (request, reply) => {
  const body = authSchema.parse(request.body);
  const isValid = validateTelegramInitData(body.initData, env.BOT_TOKEN);
  if (!isValid) {
    return reply.status(401).send({ error: "Invalid initData" });
  }
  const data = parseInitData(body.initData);
  const telegramId = data.user?.id?.toString();
  if (!telegramId) {
    return reply.status(400).send({ error: "Missing telegram user" });
  }

  const user = await prisma.user.upsert({
    where: { telegramId },
    update: {
      username: data.user?.username,
      firstName: data.user?.first_name,
      lastName: data.user?.last_name
    },
    create: {
      id: crypto.randomUUID(),
      telegramId,
      username: data.user?.username,
      firstName: data.user?.first_name,
      lastName: data.user?.last_name
    }
  });

  const token = server.jwt.sign({ userId: user.id });
  return { token, userId: user.id, premiumUntil: user.premiumUntil };
});

const createStorySchema = z.object({
  theme: z.string().min(1),
  ageGroup: z.string(),
  style: z.string(),
  duration: z.string(),
  narrator: z.string(),
  moral: z.string().optional(),
  ending: z.string()
});

server.post("/api/stories", { preHandler: server.authenticate }, async (request, reply) => {
  const payload = createStorySchema.parse(request.body);
  const { userId } = jwtSchema.parse(request.user);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return reply.status(401).send({ error: "Unauthorized" });
  }

  const activeStory = await prisma.story.findFirst({
    where: { userId, status: { in: [StoryStatus.generating_text, StoryStatus.generating_audio] } }
  });
  if (activeStory) {
    return reply.status(429).send({ error: "Story generation already in progress" });
  }

  const now = new Date();
  const isPremium = user.premiumUntil && user.premiumUntil > now;
  const limitWindow = isPremium ? { hours: 24, max: 30 } : { hours: 1, max: 5 };
  const since = new Date(now.getTime() - limitWindow.hours * 60 * 60 * 1000);

  const count = await prisma.story.count({ where: { userId, createdAt: { gte: since } } });
  if (count >= limitWindow.max) {
    return reply.status(429).send({ error: "Rate limit exceeded" });
  }

  const story = await prisma.story.create({
    data: {
      userId,
      status: StoryStatus.generating_text,
      theme: payload.theme,
      ageGroup: payload.ageGroup,
      style: payload.style,
      duration: payload.duration,
      narrator: payload.narrator,
      moral: payload.moral,
      ending: payload.ending
    }
  });

  void processStory(story.id, userId);

  return { id: story.id, status: story.status };
});

server.get("/api/stories", { preHandler: server.authenticate }, async (request) => {
  const { userId } = jwtSchema.parse(request.user);
  const stories = await prisma.story.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 20
  });
  return stories;
});

server.get("/api/stories/:id", { preHandler: server.authenticate }, async (request, reply) => {
  const { userId } = jwtSchema.parse(request.user);
  const id = (request.params as { id: string }).id;
  const story = await prisma.story.findFirst({ where: { id, userId } });
  if (!story) {
    return reply.status(404).send({ error: "Not found" });
  }
  return story;
});

server.get("/api/stories/:id/audio", { preHandler: server.authenticate }, async (request, reply) => {
  const { userId } = jwtSchema.parse(request.user);
  const id = (request.params as { id: string }).id;
  const story = await prisma.story.findFirst({ where: { id, userId } });
  if (!story || !story.audioPath) {
    return reply.status(404).send({ error: "Audio not ready" });
  }
  const resolvedPath = path.resolve(env.STORAGE_DIR, story.audioPath);
  const stats = await stat(resolvedPath);
  reply.header("Content-Type", "audio/mpeg");
  reply.header("Content-Length", stats.size);
  return reply.send(createReadStream(resolvedPath));
});

server.post("/api/admin/premium", async (request, reply) => {
  const authHeader = request.headers.authorization || "";
  const token = authHeader.replace("Bearer ", "");
  if (!token || token !== env.ADMIN_SECRET) {
    return reply.status(401).send({ error: "Unauthorized" });
  }
  const schema = z.object({ telegramId: z.string(), days: z.number().int().positive() });
  const payload = schema.parse(request.body);
  const user = await prisma.user.findUnique({ where: { telegramId: payload.telegramId } });
  if (!user) {
    return reply.status(404).send({ error: "User not found" });
  }
  const until = new Date();
  until.setDate(until.getDate() + payload.days);
  const updated = await prisma.user.update({ where: { id: user.id }, data: { premiumUntil: until } });
  return { premiumUntil: updated.premiumUntil };
});

server.get("/health", async () => ({ status: "ok" }));

async function processStory(storyId: string, userId: string) {
  try {
    const story = await prisma.story.findFirst({ where: { id: storyId, userId } });
    if (!story) {
      return;
    }

    const text = await generateStoryText(story);
    await prisma.story.update({
      where: { id: storyId },
      data: { status: StoryStatus.generating_audio, text }
    });

    const audioPath = await generateStoryAudio(storyId, text, story.narrator);
    await prisma.story.update({
      where: { id: storyId },
      data: { status: StoryStatus.ready, audioPath }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    await prisma.story.update({
      where: { id: storyId },
      data: { status: StoryStatus.error, errorMessage: message }
    });
    server.log.error({ err: error }, "Story processing failed");
  }
}

async function generateStoryText(story: {
  theme: string;
  ageGroup: string;
  style: string;
  duration: string;
  narrator: string;
  moral: string | null;
  ending: string;
}) {
  const maxWords = story.duration === "premium" ? 3600 : 900;
  const prompt = `Ты — детский писатель. Напиши сказку на русском языке.\n` +
    `Тема: ${story.theme}.\n` +
    `Возраст: ${story.ageGroup}.\n` +
    `Стиль: ${story.style}.\n` +
    `Мораль: ${story.moral || "без явной морали"}.\n` +
    `Концовка: ${story.ending}.\n` +
    `Ограничение по длине: до ${maxWords} слов.\n` +
    `Сказка должна быть цельной и законченной.`;

  const response = await fetch(`${env.LLM_BASE_URL}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.LLM_API_KEY}`
    },
    body: JSON.stringify({
      model: env.LLM_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.8
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`LLM error: ${response.status} ${errorText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error("Empty story response");
  }
  return text;
}

async function generateStoryAudio(storyId: string, text: string, narrator: string) {
  await ensureDir(env.STORAGE_DIR);
  const fileName = `${storyId}.${env.OUTPUT_AUDIO_FORMAT}`;
  const filePath = path.join(env.STORAGE_DIR, fileName);

  const response = await fetch(`${env.TTS_BASE_URL}/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      quality: "hq",
      format: env.OUTPUT_AUDIO_FORMAT,
      narrator
    })
  });

  if (!response.ok || !response.body) {
    const errorText = await response.text();
    throw new Error(`TTS error: ${response.status} ${errorText}`);
  }

  await pipeline(response.body, createWriteStream(filePath));
  return fileName;
}

function parseInitData(initData: string) {
  const params = new URLSearchParams(initData);
  const result: Record<string, string> = {};
  params.forEach((value, key) => {
    result[key] = value;
  });
  const user = result.user ? JSON.parse(result.user) : undefined;
  return { ...result, user } as {
    user?: {
      id?: number;
      username?: string;
      first_name?: string;
      last_name?: string;
    };
  };
}

function validateTelegramInitData(initData: string, botToken: string) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return false;

  const dataCheckString = Array.from(params.entries())
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const computedHash = crypto.createHmac("sha256", secret).update(dataCheckString).digest("hex");
  if (hash.length !== computedHash.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(computedHash));
}

async function ensureDir(dir: string) {
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
}

const port = 8080;
server.listen({ port, host: "0.0.0.0" });
