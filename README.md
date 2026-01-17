# Telegram Fairy Tale MVP

Monorepo with Telegram Mini App, Bot, API, and local CosyVoice3 TTS.

## Structure
- `apps/api`: Fastify + Prisma API
- `apps/bot`: Telegraf bot
- `apps/web`: Vite React mini app UI
- `services/tts`: FastAPI TTS service (CosyVoice3)

## Requirements
- Docker + Docker Compose

## Quick Start
```bash
cp .env.example .env
# fill in BOT_TOKEN, LLM_API_KEY, JWT_SECRET

docker compose up -d --build
```

## Notes
- SQLite DB stored at `/data/db.sqlite` (volume)
- Audio saved to `/data/storage`
- TTS models cached at `/models`
