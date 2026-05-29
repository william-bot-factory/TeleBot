# Telegram Bot Feasibility Test — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy a minimal Telegram Bot using Next.js + grammY on Vercel to validate webhook message flow end-to-end.

**Architecture:** Next.js App Router provides a `/api/webhook` endpoint. grammY processes incoming Telegram updates via webhook. Bot commands (`/start`, `/help`, `/ping`) and text echo validate the full message chain. A one-time script registers the webhook URL with Telegram after deployment.

**Tech Stack:** Next.js 15, TypeScript, grammY, Vercel

---

## File Structure

| File | Responsibility |
|------|---------------|
| `package.json` | Dependencies: next, react, react-dom, grammY, dotenv |
| `tsconfig.json` | TypeScript config for Next.js |
| `next.config.ts` | Next.js configuration |
| `src/bot/index.ts` | Bot instance creation, webhook adapter, command registration |
| `src/bot/commands.ts` | Command handler functions: /start, /help, /ping, echo, inline keyboard |
| `src/app/api/webhook/route.ts` | POST handler — receives Telegram updates, passes to grammY |
| `src/app/page.tsx` | Simple HTML status page confirming the bot service is running |
| `scripts/set-webhook.ts` | CLI script to register webhook URL with Telegram API |
| `.env.example` | Documents required env vars |
| `.gitignore` | Standard Next.js gitignore |

---

### Task 1: Initialize Next.js Project

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `next.config.ts`
- Create: `.gitignore`
- Create: `.env.example`

- [ ] **Step 1: Initialize package.json with dependencies**

```bash
cd /Users/wangwei/Documents/02Work/0200CodeSpace/teleBot
npm init -y
```

Then overwrite `package.json`:

```json
{
  "name": "tele-bot",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "set-webhook": "npx tsx scripts/set-webhook.ts"
  },
  "dependencies": {
    "grammy": "^1.36.1",
    "next": "^15.3.2",
    "react": "^19.1.0",
    "react-dom": "^19.1.0"
  },
  "devDependencies": {
    "@types/node": "^22.15.0",
    "@types/react": "^19.1.0",
    "@types/react-dom": "^19.1.0",
    "tsx": "^4.19.0",
    "typescript": "^5.8.0"
  }
}
```

- [ ] **Step 2: Install dependencies**

```bash
npm install
```

- [ ] **Step 3: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 4: Create next.config.ts**

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {};

export default nextConfig;
```

- [ ] **Step 5: Create .gitignore**

```
# dependencies
/node_modules

# next.js
/.next/
/out/

# production
/build

# misc
.DS_Store
*.pem

# debug
npm-debug.log*

# env files
.env
.env.local
.env*.local

# vercel
.vercel

# typescript
*.tsbuildinfo
next-env.d.ts
```

- [ ] **Step 6: Create .env.example**

```
BOT_TOKEN=your_telegram_bot_token_here
WEBHOOK_URL=https://your-app.vercel.app
```

- [ ] **Step 7: Initialize git and commit**

```bash
git init
git add package.json package-lock.json tsconfig.json next.config.ts .gitignore .env.example
git commit -m "chore: initialize Next.js project with grammY"
```

---

### Task 2: Create Bot Core

**Files:**
- Create: `src/bot/index.ts`

- [ ] **Step 1: Create the bot module**

Create `src/bot/index.ts`:

```typescript
import { Bot, webhookCallback } from "grammy";
import { registerCommands } from "./commands";

const token = process.env.BOT_TOKEN;
if (!token) {
  throw new Error("BOT_TOKEN environment variable is not set");
}

const bot = new Bot(token);
registerCommands(bot);

export const handleUpdate = webhookCallback(bot, "next-js");
export default bot;
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: may have errors from missing `registerCommands` — that's expected, will resolve in Task 3.

---

### Task 3: Implement Bot Commands

**Files:**
- Create: `src/bot/commands.ts`

- [ ] **Step 1: Create command handlers**

Create `src/bot/commands.ts`:

```typescript
import type { Bot } from "grammy";
import { InlineKeyboard } from "grammy";

export function registerCommands(bot: Bot) {
  bot.command("start", async (ctx) => {
    await ctx.reply(
      "Hello! I'm a Telegram Bot running on Next.js + grammY.\n\nUse /help to see available commands."
    );
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(
      "Available commands:\n" +
        "/start — Welcome message\n" +
        "/help — Show this help\n" +
        "/ping — Check bot response\n" +
        "/demo — Inline keyboard demo"
    );
  });

  bot.command("ping", async (ctx) => {
    const start = ctx.msg.date;
    const now = Math.floor(Date.now() / 1000);
    await ctx.reply(`pong (latency: ~${now - start}s)`);
  });

  bot.command("demo", async (ctx) => {
    const keyboard = new InlineKeyboard()
      .text("A", "pressed:a")
      .text("B", "pressed:b");
    await ctx.reply("Inline keyboard demo:", { reply_markup: keyboard });
  });

  bot.callbackQuery(/^pressed:(.+)$/, async (ctx) => {
    const value = ctx.match[1];
    await ctx.answerCallbackQuery(`You pressed: ${value}`);
  });

  bot.on("message:text", async (ctx) => {
    await ctx.reply(`Echo: ${ctx.message.text}`);
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: PASS (no errors)

- [ ] **Step 3: Commit**

```bash
git add src/bot/
git commit -m "feat: add bot core and command handlers"
```

---

### Task 4: Create Webhook API Route

**Files:**
- Create: `src/app/api/webhook/route.ts`

- [ ] **Step 1: Create the webhook route handler**

Create `src/app/api/webhook/route.ts`:

```typescript
import { handleUpdate } from "@/bot";

export async function POST(req: Request) {
  try {
    return await handleUpdate(req);
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response("Error processing update", { status: 500 });
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/app/api/
git commit -m "feat: add webhook API route"
```

---

### Task 5: Create Status Page

**Files:**
- Create: `src/app/page.tsx`
- Create: `src/app/layout.tsx`

- [ ] **Step 1: Create layout.tsx**

Create `src/app/layout.tsx`:

```typescript
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Telegram Bot",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 2: Create page.tsx**

Create `src/app/page.tsx`:

```typescript
export default function Home() {
  return (
    <main style={{ padding: "2rem", fontFamily: "monospace" }}>
      <h1>Telegram Bot</h1>
      <p>Status: running</p>
      <p>Webhook endpoint: /api/webhook</p>
    </main>
  );
}
```

- [ ] **Step 3: Verify build succeeds**

```bash
npm run build
```

Expected: Build completes successfully

- [ ] **Step 4: Commit**

```bash
git add src/app/layout.tsx src/app/page.tsx
git commit -m "feat: add status page"
```

---

### Task 6: Create Webhook Setup Script

**Files:**
- Create: `scripts/set-webhook.ts`

- [ ] **Step 1: Create the webhook registration script**

Create `scripts/set-webhook.ts`:

```typescript
import "dotenv/config";
import fs from "fs";
import path from "path";

const token = process.env.BOT_TOKEN;
const webhookUrl = process.env.WEBHOOK_URL;

if (!token || !webhookUrl) {
  console.error("Missing BOT_TOKEN or WEBHOOK_URL in environment");
  process.exit(1);
}

const url = `https://api.telegram.org/bot${token}/setWebhook`;

async function setWebhook() {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: `${webhookUrl}/api/webhook` }),
  });
  const data = await res.json();
  if (data.ok) {
    console.log("Webhook set successfully:", data.description);
  } else {
    console.error("Failed to set webhook:", data);
    process.exit(1);
  }
}

setWebhook();
```

- [ ] **Step 2: Add dotenv to devDependencies for the script**

Add to `package.json` devDependencies:

```json
"dotenv": "^16.5.0"
```

Then install:

```bash
npm install
```

- [ ] **Step 3: Commit**

```bash
git add scripts/ package.json package-lock.json
git commit -m "feat: add webhook setup script"
```

---

### Task 7: Local Dev Verification

- [ ] **Step 1: Create .env.local with your bot token**

Create `.env.local` (this file is gitignored):

```
BOT_TOKEN=<your actual bot token from @BotFather>
WEBHOOK_URL=https://your-ngrok-or-vercel-url
```

- [ ] **Step 2: Start dev server**

```bash
npm run dev
```

Expected: Server starts on http://localhost:3000

- [ ] **Step 3: Test webhook endpoint responds**

```bash
curl -X POST http://localhost:3000/api/webhook \
  -H "Content-Type: application/json" \
  -d '{"update_id": 1, "message": {"message_id": 1, "date": 0, "chat": {"id": 1, "type": "private"}, "text": "/ping"}}'
```

Expected: 200 response (grammY processes the update, bot API call will fail since token/chat is fake, but endpoint itself works)

- [ ] **Step 4: Test with real Telegram messages (via ngrok or deploy to Vercel)**

If testing locally, expose via ngrok:
```bash
ngrok http 3000
```

Then run the set-webhook script with the ngrok URL, and send messages to your bot in Telegram.

- [ ] **Step 5: Final commit if any fixes were needed**

```bash
git add -A
git commit -m "fix: adjustments from local testing"
```
