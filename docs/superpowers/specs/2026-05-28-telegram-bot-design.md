# Telegram Bot Feasibility Test — Design Spec

## Goal

Validate that a Telegram Bot can be built and deployed using Next.js + grammY on Vercel, with a working webhook message flow.

## Tech Stack

- **Next.js 15** (App Router, TypeScript)
- **grammY** — Telegram Bot framework
- **Vercel** — deployment

## Architecture

```
Telegram User → Telegram API → POST /api/webhook → grammY → reply
```

1. Deploy to Vercel, run `set-webhook.ts` once to register the webhook URL with Telegram.
2. Every user message triggers a POST to `/api/webhook`.
3. grammY processes the update via registered commands/handlers and replies.

## Project Structure

```
teleBot/
├── src/
│   ├── app/
│   │   ├── api/webhook/route.ts    # Webhook endpoint
│   │   └── page.tsx                # Simple status page
│   └── bot/
│       ├── index.ts                # Bot init & command registration
│       └── commands.ts             # Command handlers
├── scripts/
│   └── set-webhook.ts             # One-time webhook registration
├── .env.local                      # BOT_TOKEN, WEBHOOK_URL
├── next.config.ts
├── package.json
└── tsconfig.json
```

## Bot Commands

| Command  | Response                         | Purpose                    |
|----------|----------------------------------|----------------------------|
| `/start` | Welcome message                  | Confirm bot is alive       |
| `/help`  | List available commands          | Discoverability            |
| `/ping`  | `pong`                           | Response latency check     |

**Text echo:** Plain text messages are echoed back to verify the full send/receive chain.

**Inline keyboard:** One simple inline keyboard example to validate interactive components.

## Environment Variables

| Variable       | Source                        |
|----------------|-------------------------------|
| `BOT_TOKEN`    | @BotFather on Telegram        |
| `WEBHOOK_URL`  | Vercel deployment domain      |

## Deployment

1. Push to GitHub → connect repo to Vercel.
2. Add `BOT_TOKEN` and `WEBHOOK_URL` in Vercel project settings.
3. Run `npx tsx scripts/set-webhook.ts` once after first deploy.

## Out of Scope

- Database / persistence
- User authentication
- Session state management
- Admin dashboard
