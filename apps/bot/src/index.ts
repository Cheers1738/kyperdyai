import { Telegraf, Markup } from "telegraf";
import fetch from "node-fetch";

const env = {
  BOT_TOKEN: process.env.BOT_TOKEN || "",
  WEBAPP_URL: process.env.WEBAPP_URL || "http://localhost:5173",
  API_BASE_URL: process.env.API_BASE_URL || "http://localhost:8080",
  ADMIN_SECRET: process.env.ADMIN_SECRET || "",
  ADMIN_TELEGRAM_IDS: process.env.ADMIN_TELEGRAM_IDS || ""
};

if (!env.BOT_TOKEN) {
  throw new Error("BOT_TOKEN is required");
}

const bot = new Telegraf(env.BOT_TOKEN);
const adminIds = env.ADMIN_TELEGRAM_IDS.split(",").map((id) => id.trim()).filter(Boolean);

bot.start(async (ctx) => {
  await ctx.reply(
    "Привет! Открой мини-приложение, чтобы создать сказку.",
    Markup.inlineKeyboard([
      Markup.button.webApp("Открыть Mini App", env.WEBAPP_URL)
    ])
  );
});

bot.command("admin_premium", async (ctx) => {
  const fromId = ctx.from?.id?.toString() || "";
  if (!adminIds.includes(fromId)) {
    return ctx.reply("Нет доступа");
  }
  const parts = ctx.message.text.split(" ");
  if (parts.length < 3) {
    return ctx.reply("Использование: /admin_premium <telegramId> <days>");
  }
  const telegramId = parts[1];
  const days = Number(parts[2]);
  if (!Number.isFinite(days) || days <= 0) {
    return ctx.reply("Days должен быть числом > 0");
  }

  const response = await fetch(`${env.API_BASE_URL}/api/admin/premium`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.ADMIN_SECRET}`
    },
    body: JSON.stringify({ telegramId, days })
  });

  if (!response.ok) {
    const errorText = await response.text();
    return ctx.reply(`Ошибка: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  return ctx.reply(`Premium активирован до ${data.premiumUntil}`);
});

bot.launch();

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
