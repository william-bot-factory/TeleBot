# DeepSeek AI 对话集成 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 集成 DeepSeek 大模型到 Telegram Bot，实现私聊直接对话、群聊 @bot 触发的多轮 AI 对话。

**Architecture:** 新增两个模块 — `deepseek.ts`（API 客户端）和 `conversation.ts`（内存对话历史管理），修改 `commands.ts` 替换文本回显为 AI 对话逻辑。使用 fetch 直接调用 DeepSeek API，零额外依赖。

**Tech Stack:** grammY, Next.js 15 App Router, DeepSeek API (OpenAI-compatible), TypeScript

---

## File Structure

| Action | File | Responsibility |
|--------|------|----------------|
| Create | `src/bot/deepseek.ts` | DeepSeek API 客户端，调用 `/v1/chat/completions` |
| Create | `src/bot/conversation.ts` | 内存对话历史管理，按 chatId 存储消息 |
| Modify | `src/bot/commands.ts` | 替换回显为 AI 对话，新增 /new 命令，更新 /help |
| Modify | `.env.example` | 添加 DEEPSEEK_API_KEY 等环境变量说明 |

---

### Task 1: 创建对话历史管理模块

**Files:**
- Create: `src/bot/conversation.ts`

- [ ] **Step 1: 创建 `src/bot/conversation.ts`**

```ts
export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

const MAX_MESSAGES = 40; // 20 轮对话

export class MemoryStore {
  private histories = new Map<number, Message[]>();

  getHistory(chatId: number): Message[] {
    return this.histories.get(chatId) ?? [];
  }

  pushMessage(chatId: number, role: "user" | "assistant", content: string): void {
    let history = this.histories.get(chatId);
    if (!history) {
      history = [];
      this.histories.set(chatId, history);
    }
    history.push({ role, content });
    if (history.length > MAX_MESSAGES) {
      history.splice(0, history.length - MAX_MESSAGES);
    }
  }

  clearHistory(chatId: number): void {
    this.histories.delete(chatId);
  }
}

export const memoryStore = new MemoryStore();
```

- [ ] **Step 2: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无报错

- [ ] **Step 3: Commit**

```bash
git add src/bot/conversation.ts
git commit -m "feat: add conversation memory store"
```

---

### Task 2: 创建 DeepSeek API 客户端模块

**Files:**
- Create: `src/bot/deepseek.ts`

- [ ] **Step 1: 创建 `src/bot/deepseek.ts`**

```ts
import type { Message } from "./conversation";

const DEEPSEEK_API_KEY = () => process.env.DEEPSEEK_API_KEY ?? "";
const DEEPSEEK_BASE_URL = () => process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com";
const DEEPSEEK_MODEL = () => process.env.DEEPSEEK_MODEL ?? "deepseek-v4";

const SYSTEM_PROMPT = "你是一个友好的 Telegram 助手。用简洁自然的中文回复。";
const TIMEOUT_MS = 30_000;

interface ChatCompletionResponse {
  choices: { message: { content: string } }[];
}

export async function chat(userMessages: Message[]): Promise<string> {
  const apiKey = DEEPSEEK_API_KEY();
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is not set");
  }

  const messages: Message[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...userMessages,
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(`${DEEPSEEK_BASE_URL()}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL(),
        messages,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`DeepSeek API error: ${res.status} ${text}`);
    }

    const data = (await res.json()) as ChatCompletionResponse;
    return data.choices[0].message.content;
  } finally {
    clearTimeout(timer);
  }
}
```

- [ ] **Step 2: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无报错

- [ ] **Step 3: Commit**

```bash
git add src/bot/deepseek.ts
git commit -m "feat: add DeepSeek API client"
```

---

### Task 3: 修改命令模块 — 集成 AI 对话

**Files:**
- Modify: `src/bot/commands.ts`

- [ ] **Step 1: 替换 `src/bot/commands.ts` 的全部内容**

```ts
import type { Bot } from "grammy";
import { InlineKeyboard } from "grammy";
import { chat } from "./deepseek";
import { memoryStore } from "./conversation";

export function registerCommands(bot: Bot) {
  bot.command("start", async (ctx) => {
    await ctx.reply(
      "Hello! I'm a Telegram Bot with DeepSeek AI.\n\nUse /help to see available commands."
    );
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(
      "Available commands:\n" +
        "/start — Welcome message\n" +
        "/help — Show this help\n" +
        "/ping — Check bot response\n" +
        "/demo — Inline keyboard demo\n" +
        "/new — Start a new conversation"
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

  bot.command("new", async (ctx) => {
    const chatId = ctx.chat.id;
    memoryStore.clearHistory(chatId);
    await ctx.reply("已开始新对话，之前的聊天记录已清除。");
  });

  bot.on("message:text", async (ctx) => {
    const chatId = ctx.chat.id;
    const text = ctx.message.text;
    const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";

    // 群聊中：只有 @bot 提及或回复机器人消息时才触发
    if (isGroup) {
      const mentioned = ctx.message.entities?.some(
        (e) => e.type === "mention" || e.type === "text_mention"
      );
      const isReplyToBot =
        ctx.message.reply_to_message?.from?.id === ctx.me.id;

      if (!mentioned && !isReplyToBot) {
        return;
      }
    }

    // 提取实际文本（去掉 @bot 提及部分）
    const cleanText = isGroup
      ? text.replace(/@\w+\s*/, "").trim()
      : text;

    if (!cleanText) return;

    try {
      await ctx.replyWithChatAction("typing");

      memoryStore.pushMessage(chatId, "user", cleanText);
      const history = memoryStore.getHistory(chatId);
      const reply = await chat(history);
      memoryStore.pushMessage(chatId, "assistant", reply);

      await ctx.reply(reply);
    } catch (error) {
      console.error("DeepSeek chat error:", error);
      await ctx.reply("AI 服务暂时不可用，请稍后再试。");
    }
  });
}
```

- [ ] **Step 2: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无报错

- [ ] **Step 3: Commit**

```bash
git add src/bot/commands.ts
git commit -m "feat: integrate DeepSeek AI chat with multi-turn conversation"
```

---

### Task 4: 更新环境变量配置文件

**Files:**
- Modify: `.env.example`

- [ ] **Step 1: 更新 `.env.example`，追加 DeepSeek 环境变量**

将 `.env.example` 内容替换为：

```
BOT_TOKEN=your_telegram_bot_token_here
WEBHOOK_URL=https://your-app.vercel.app
DEEPSEEK_API_KEY=your_deepseek_api_key_here
# DEEPSEEK_MODEL=deepseek-v4
# DEEPSEEK_BASE_URL=https://api.deepseek.com
```

- [ ] **Step 2: Commit**

```bash
git add .env.example
git commit -m "docs: add DeepSeek env vars to .env.example"
```

---

### Task 5: 构建验证与本地测试

- [ ] **Step 1: 确保 `.env.local` 中配置了 `DEEPSEEK_API_KEY`**

检查 `.env.local` 包含：
```
DEEPSEEK_API_KEY=<用户的真实 key>
```

- [ ] **Step 2: 运行 `next build` 验证生产构建通过**

Run: `npm run build`
Expected: 构建成功，无 TypeScript 或编译错误

- [ ] **Step 3: 运行 `npm run dev` 启动开发服务器**

Run: `npm run dev`
Expected: 服务器在 http://localhost:3000 启动

- [ ] **Step 4: 使用 curl 模拟 Telegram webhook 消息测试对话**

私聊文本消息测试：

```bash
curl -X POST http://localhost:3000/api/webhook \
  -H "Content-Type: application/json" \
  -d '{
    "update_id": 1,
    "message": {
      "message_id": 1,
      "date": 1709000000,
      "chat": {"id": 12345, "type": "private"},
      "from": {"id": 12345, "is_bot": false, "first_name": "Test"},
      "text": "你好"
    }
  }'
```

Expected: 返回 "OK"，控制台日志显示 DeepSeek API 被调用并返回回复。

- [ ] **Step 5: Final commit（如有修复）**

```bash
git add -A
git commit -m "fix: address build issues from integration testing"
```
