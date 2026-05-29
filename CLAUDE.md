# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A Telegram Bot feasibility test built with Next.js 15 (App Router) + grammY, deployed to Vercel via webhooks.

## Commands

```bash
npm run dev          # Start dev server (http://localhost:3000)
npm run build        # Production build
npm run start        # Start production server
npm run set-webhook  # Register webhook URL with Telegram (run once after deploy)
```

TypeScript check: `npx tsc --noEmit`

## Architecture

**Webhook flow:** Telegram → POST `/api/webhook` → `getBot().handleUpdate(body)` → command handlers → reply

- `src/bot/index.ts` — Async lazy-initialized Bot singleton via `getBot()`. Defers `bot.init()` to avoid build-time crash when `BOT_TOKEN` is absent and to satisfy grammY's init requirement.
- `src/bot/commands.ts` — All command handlers (/start, /help, /ping, /demo, callback queries, text echo)
- `src/app/api/webhook/route.ts` — Next.js App Router POST handler, parses JSON body and passes to grammY
- `src/app/page.tsx` — Static status page
- `scripts/set-webhook.ts` — CLI script to register the webhook URL with Telegram API

**Key design decisions:**
- grammY's `"next-js"` adapter is for Pages Router only. This project uses `bot.handleUpdate()` directly, which is compatible with the App Router's `Request`/`Response` pattern.
- Bot is lazily initialized via `async getBot()` with `await bot.init()` to fetch bot info from Telegram API on first request. This is required by grammY before processing updates.
- `BOT_TOKEN` is read at runtime (not import time) so `next build` succeeds without environment variables.

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `BOT_TOKEN` | Telegram Bot API token (from @BotFather) |
| `WEBHOOK_URL` | Public URL of the deployed app (e.g. `https://xxx.vercel.app`) |

## Deployment

1. Push to GitHub → connect to Vercel
2. Set `BOT_TOKEN` and `WEBHOOK_URL` in Vercel project settings
3. Run `npm run set-webhook` once after first deploy
