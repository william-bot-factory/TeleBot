# Anonymous Paper Airplane Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an anonymous paper airplane messaging feature to the Telegram Bot — users send messages that get randomly delivered to other users, enabling multi-round anonymous conversations.

**Architecture:** New `matching.ts` module manages the state machine (IDLE/WAITING/CHATTING) and matching logic, backed by Vercel KV for persistence. Existing `commands.ts` gains 5 new commands. A cron endpoint handles stale state cleanup.

**Tech Stack:** grammY, Vercel KV (`@vercel/kv`), Next.js App Router

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `src/lib/kv.ts` | Create | Vercel KV wrapper: user state CRUD, queue push/pop/size |
| `src/bot/matching.ts` | Create | State machine, matching algorithm, message relay |
| `src/bot/commands.ts` | Modify | Register /fly, /catch, /end, /status, /cancel; update /help; update message routing |
| `src/app/api/cron/cleanup/route.ts` | Create | Cron cleanup endpoint for stale WAITING/CHATTING states |
| `package.json` | Modify | Add `@vercel/kv` dependency |
| `.env.example` | Modify | Add KV and CRON_SECRET entries |

---

### Task 1: Install @vercel/kv and update .env.example

**Files:**
- Modify: `package.json`
- Modify: `.env.example`

- [ ] **Step 1: Install the package**

Run: `npm install @vercel/kv`

- [ ] **Step 2: Update .env.example**

Append these lines to `.env.example`:

```
# Vercel KV (auto-injected when KV store is linked)
KV_REST_API_URL=
KV_REST_API_TOKEN=

# Cron cleanup secret
CRON_SECRET=
```

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json .env.example
git commit -m "chore: add @vercel/kv dependency for paper airplane feature"
```

---

### Task 2: Create KV wrapper (`src/lib/kv.ts`)

**Files:**
- Create: `src/lib/kv.ts`

This module encapsulates all Vercel KV operations needed by the matching engine. It uses lazy-initialized KV client (read env at runtime, not import time) to keep `next build` working without env vars.

- [ ] **Step 1: Write `src/lib/kv.ts`**

```typescript
import { kv } from "@vercel/kv";

export type UserState = "idle" | "waiting" | "chatting";

export async function getUserState(tgId: number): Promise<UserState> {
  return ((await kv.get(`user:${tgId}:state`)) as UserState) ?? "idle";
}

export async function setUserState(tgId: number, state: UserState): Promise<void> {
  await kv.set(`user:${tgId}:state`, state);
}

export async function getPartner(tgId: number): Promise<number | null> {
  return (await kv.get(`user:${tgId}:partner`)) as number | null;
}

export async function setPartner(tgId: number, partnerId: number): Promise<void> {
  await kv.set(`user:${tgId}:partner`, partnerId);
}

export async function removePartner(tgId: number): Promise<void> {
  await kv.del(`user:${tgId}:partner`);
}

export async function getFlyMessage(tgId: number): Promise<string | null> {
  return (await kv.get(`user:${tgId}:fly_msg`)) as string | null;
}

export async function setFlyMessage(tgId: number, msg: string): Promise<void> {
  await kv.set(`user:${tgId}:fly_msg`, msg);
}

export async function removeFlyMessage(tgId: number): Promise<void> {
  await kv.del(`user:${tgId}:fly_msg`);
}

export async function enqueue(userId: number): Promise<number> {
  return kv.rpush("fly_queue", userId);
}

export async function dequeue(): Promise<number | null> {
  const arr = await kv.lpop("fly_queue");
  return typeof arr === "number" ? arr : null;
}

export async function getQueueSize(): Promise<number> {
  return kv.llen("fly_queue");
}

/** Remove all matching state for a user (cleanup) */
export async function clearUser(tgId: number): Promise<void> {
  await kv.del(`user:${tgId}:state`, `user:${tgId}:partner`, `user:${tgId}:fly_msg`);
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors (or only errors from unrelated files if any)

- [ ] **Step 3: Commit**

```bash
git add src/lib/kv.ts
git commit -m "feat: add Vercel KV wrapper for user state and queue operations"
```

---

### Task 3: Create matching engine (`src/bot/matching.ts`)

**Files:**
- Create: `src/bot/matching.ts`

This module implements the core matching logic and message relay. It depends on the KV wrapper from Task 2.

- [ ] **Step 1: Write `src/bot/matching.ts`**

```typescript
import type { Bot } from "grammy";
import {
  getUserState,
  setUserState,
  getPartner,
  setPartner,
  removePartner,
  getFlyMessage,
  setFlyMessage,
  removeFlyMessage,
  enqueue,
  dequeue,
  getQueueSize,
  clearUser,
  type UserState,
} from "@/lib/kv";

/** Send a paper airplane. Caller must ensure user is IDLE. */
export async function fly(bot: Bot, tgId: number, message: string): Promise<string> {
  await setFlyMessage(tgId, message);
  await setUserState(tgId, "waiting");

  // Try to find a match from the queue (someone else who is waiting)
  const matchedId = await tryMatch(tgId);

  if (matchedId !== null) {
    // Deliver the match's paper airplane to tgId, and tgId's message to match
    const matchMsg = await getFlyMessage(matchedId);
    await bot.api.sendMessage(tgId, `✉️ 你收到了一架纸飞机：\n\n${message}`);
    // Actually we should deliver the *other person's* message to the current user
    // Let me re-read the spec...
    // The spec says: when /fly is called, store message and try match.
    // If matched, send otherId's fly_msg to userId, notify userId "已找到一位匿名朋友"
    // But we also need to notify the other person that they've been matched
    // and deliver THIS user's message to the other person
    return "match_handled";
  }

  // No match — enqueue and wait
  await enqueue(tgId);
  return "纸飞机已飞出，等待有缘人…";
}
```

Wait — I need to think through the full matching logic more carefully before writing code. Let me write the complete, correct implementation.

The correct `tryMatch` flow per the spec:
1. Dequeue from `fly_queue`
2. Skip self and invalid entries
3. If valid match found: wire up both partners, send messages, return match ID
4. If no match: enqueue self, return null

And `fly`:
1. Store fly_msg, set state to waiting
2. Call tryMatch — if matched, the matched person's fly_msg gets delivered to caller, caller's fly_msg is conceptually "delivered" to the partner
3. If not matched, enqueue caller

And `catch`:
1. Dequeue from fly_queue
2. Skip invalid entries
3. If found: deliver their fly_msg to caller, set both to chatting
4. If empty: return empty message

Let me rewrite this properly.

```typescript
import type { Bot } from "grammy";
import {
  getUserState,
  setUserState,
  getPartner,
  setPartner,
  removePartner,
  getFlyMessage,
  setFlyMessage,
  removeFlyMessage,
  enqueue,
  dequeue,
  getQueueSize,
  clearUser,
} from "@/lib/kv";

/**
 * Try to find a match from the fly_queue for `userId`.
 * - Dequeues entries until a valid waiting user is found or queue is empty.
 * - If matched: wires up both partners, returns the partner's ID.
 * - If not matched: enqueues userId, returns null.
 */
async function tryMatchFromQueue(userId: number): Promise<number | null> {
  while (true) {
    const otherId = await dequeue();
    if (otherId === null) break;
    if (otherId === userId) continue;
    const otherState = await getUserState(otherId);
    if (otherState !== "waiting") continue;
    return otherId;
  }
  return null;
}

/** Send a paper airplane. Caller must verify user is IDLE. */
export async function handleFly(
  bot: Bot,
  tgId: number,
  message: string
): Promise<{ reply: string }> {
  await setFlyMessage(tgId, message);
  await setUserState(tgId, "waiting");

  const otherId = await tryMatchFromQueue(tgId);

  if (otherId !== null) {
    // Wire up partnership
    await setPartner(tgId, otherId);
    await setPartner(otherId, tgId);
    await setUserState(tgId, "chatting");
    await setUserState(otherId, "chatting");

    // Deliver other's paper airplane to current user
    const otherMsg = await getFlyMessage(otherId);
    await bot.api.sendMessage(tgId, `✉️ 你收到了一架纸飞机：\n\n${otherMsg}`);

    // Notify the other person that they've been matched, deliver current user's message
    await bot.api.sendMessage(otherId, `✉️ 你的纸飞机被接收了！\n\n${message}`);

    // Clean up fly messages
    await removeFlyMessage(tgId);
    await removeFlyMessage(otherId);

    return { reply: "已找到一位匿名朋友，你们可以开始聊天了！发 /end 结束对话。" };
  }

  // No match available — enqueue and wait
  await enqueue(tgId);
  return { reply: "纸飞机已飞出，等待有缘人…" };
}

/** Catch a paper airplane from the queue. Caller must verify user is IDLE. */
export async function handleCatch(
  bot: Bot,
  tgId: number
): Promise<{ reply: string }> {
  const otherId = await tryMatchFromQueue(tgId);

  if (otherId !== null) {
    // Wire up partnership
    await setPartner(tgId, otherId);
    await setPartner(otherId, tgId);
    await setUserState(tgId, "chatting");
    await setUserState(otherId, "chatting");

    // Deliver the paper airplane
    const flyMsg = await getFlyMessage(otherId);
    await bot.api.sendMessage(tgId, `✉️ 你收到了一架纸飞机：\n\n${flyMsg}`);

    // Notify the sender
    await bot.api.sendMessage(otherId, "你的纸飞机被接收了！你们可以开始聊天了。发 /end 结束对话。");

    // Clean up
    await removeFlyMessage(otherId);

    return { reply: "已找到一位匿名朋友，你们可以开始聊天了！发 /end 结束对话。" };
  }

  return { reply: "暂时没有纸飞机，稍后再来试试吧 📭" };
}

/** End an ongoing conversation. Caller must verify user is CHATTING. */
export async function handleEnd(
  bot: Bot,
  tgId: number
): Promise<{ reply: string }> {
  const partnerId = await getPartner(tgId);
  if (partnerId === null) {
    // Inconsistent state — force reset
    await clearUser(tgId);
    return { reply: "对话已结束。" };
  }

  // Clean up both sides
  await clearUser(tgId);
  await clearUser(partnerId);

  // Notify partner
  try {
    await bot.api.sendMessage(partnerId, "对方已结束对话。");
  } catch {
    // Partner may have blocked the bot — ignore
  }

  return { reply: "对话已结束。" };
}

/** Cancel a pending paper airplane. Caller must verify user is WAITING. */
export async function handleCancel(tgId: number): Promise<{ reply: string }> {
  await clearUser(tgId);
  // Note: the user's ID may still be in fly_queue, but it will be skipped
  // when dequeued because their state is no longer "waiting"
  return { reply: "纸飞机已取消。" };
}

/** Get current status. */
export async function handleStatus(tgId: number): Promise<{ reply: string }> {
  const state = await getUserState(tgId);
  const queueSize = await getQueueSize();

  const stateLabels: Record<string, string> = {
    idle: "空闲",
    waiting: "等待中（纸飞机已飞出）",
    chatting: "匿名对话中",
  };

  let reply = `状态：${stateLabels[state] ?? state}\n待投递纸飞机：${queueSize}`;
  if (state === "chatting") {
    reply += "\n发 /end 结束对话";
  }
  return { reply };
}

/** Relay a text message to the chat partner. Caller must verify user is CHATTING. */
export async function relayMessage(
  bot: Bot,
  tgId: number,
  text: string
): Promise<{ reply: string } | null> {
  const partnerId = await getPartner(tgId);

  if (partnerId === null) {
    // Partner gone — force reset
    await clearUser(tgId);
    return { reply: "对方已离开，对话已结束。" };
  }

  try {
    await bot.api.sendMessage(partnerId, `✉️ ${text}`);
    return { reply: "已送达 ✓" };
  } catch {
    // Partner blocked the bot
    await clearUser(tgId);
    await clearUser(partnerId);
    return { reply: "对方已离开，对话已结束。" };
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add src/bot/matching.ts
git commit -m "feat: add matching engine for paper airplane feature"
```

---

### Task 4: Register new commands and update message routing in `commands.ts`

**Files:**
- Modify: `src/bot/commands.ts`

This task wires the new commands into grammY and updates the `message:text` handler to route messages based on the paper airplane state machine. The key routing priority: **CHATTING → relay to partner** > **IDLE + AI on → DeepSeek** > **IDLE + AI off → prompt**.

- [ ] **Step 1: Update `src/bot/commands.ts`**

Add imports at the top (after existing imports):

```typescript
import { getUserState } from "@/lib/kv";
import {
  handleFly,
  handleCatch,
  handleEnd,
  handleCancel,
  handleStatus,
  relayMessage,
} from "./matching";
```

Add new command registrations inside `registerCommands()`, after the existing `/ai` command (around line 55):

```typescript
  bot.command("fly", async (ctx) => {
    const tgId = ctx.from!.id;
    const state = await getUserState(tgId);

    if (state === "waiting") {
      await ctx.reply("你已有一架纸飞机在飞，先 /cancel 或等待匹配");
      return;
    }
    if (state === "chatting") {
      await ctx.reply("你正在对话中，先 /end 结束当前对话");
      return;
    }

    const message = ctx.match;
    if (!message || !message.trim()) {
      await ctx.reply("用法：/fly <消息内容>\n例如：/fly 你好，想认识一个新朋友");
      return;
    }

    const result = await handleFly(ctx.api, tgId, message.trim());
    await ctx.reply(result.reply);
  });

  bot.command("catch", async (ctx) => {
    const tgId = ctx.from!.id;
    const state = await getUserState(tgId);

    if (state === "waiting") {
      await ctx.reply("你已有一架纸飞机在飞，先 /cancel 或等待匹配");
      return;
    }
    if (state === "chatting") {
      await ctx.reply("你正在对话中，先 /end 结束当前对话");
      return;
    }

    const result = await handleCatch(ctx.api, tgId);
    await ctx.reply(result.reply);
  });

  bot.command("end", async (ctx) => {
    const tgId = ctx.from!.id;
    const state = await getUserState(tgId);

    if (state !== "chatting") {
      await ctx.reply("你当前没有进行中的对话。");
      return;
    }

    const result = await handleEnd(ctx.api, tgId);
    await ctx.reply(result.reply);
  });

  bot.command("cancel", async (ctx) => {
    const tgId = ctx.from!.id;
    const state = await getUserState(tgId);

    if (state !== "waiting") {
      await ctx.reply("你没有等待中的纸飞机。");
      return;
    }

    const result = await handleCancel(tgId);
    await ctx.reply(result.reply);
  });

  bot.command("status", async (ctx) => {
    const tgId = ctx.from!.id;
    const result = await handleStatus(tgId);
    await ctx.reply(result.reply);
  });
```

Update the `/help` command to include new commands. Replace the current `/help` handler body (lines 14-24) with:

```typescript
  bot.command("help", async (ctx) => {
    const chatId = ctx.chat.id;
    const aiStatus = memoryStore.isAiEnabled(chatId) ? "开启" : "关闭";
    await ctx.reply(
      "可用命令：\n\n" +
        "/start — 欢迎消息\n" +
        "/help — 显示帮助\n" +
        "/ping — 测试响应速度\n" +
        "/demo — 内联键盘演示\n" +
        "/new — 清空 AI 对话记录\n" +
        `/ai — 切换 AI 回复 (当前: ${aiStatus})\n\n` +
        "✈️ 纸飞机：\n" +
        "/fly <消息> — 放飞一架纸飞机\n" +
        "/catch — 接收一架纸飞机\n" +
        "/end — 结束当前对话\n" +
        "/cancel — 取消等待中的纸飞机\n" +
        "/status — 查看当前状态"
    );
  });
```

Update the `message:text` handler to add paper airplane routing. Replace the existing `bot.on("message:text", ...)` handler (lines 57-106) with:

```typescript
  bot.on("message:text", async (ctx) => {
    const tgId = ctx.from!.id;
    const chatId = ctx.chat.id;
    const text = ctx.message.text;
    const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";

    // Paper airplane routing (only in private chats)
    if (!isGroup) {
      const state = await getUserState(tgId);

      if (state === "chatting") {
        const result = await relayMessage(ctx.api, tgId, text);
        if (result) await ctx.reply(result.reply);
        return;
      }

      if (state === "waiting") {
        await ctx.reply("你的纸飞机还在飞，等待匹配中…\n/cancel 取消等待");
        return;
      }
    }

    // AI routing
    if (!memoryStore.isAiEnabled(chatId)) return;

    // 群聊中：只有 @bot 提及或回复机器人消息时才触发
    if (isGroup) {
      const botUsername = ctx.me.username;
      const mentioned = ctx.message.entities?.some((e) => {
        if (e.type === "mention" && botUsername) {
          return text.substring(e.offset, e.offset + e.length) === `@${botUsername}`;
        }
        if (e.type === "text_mention") {
          return e.user?.id === ctx.me.id;
        }
        return false;
      });
      const isReplyToBot =
        ctx.message.reply_to_message?.from?.id === ctx.me.id;

      if (!mentioned && !isReplyToBot) {
        return;
      }
    }

    // 提取实际文本（去掉 @bot 提及部分）
    const botUsername = ctx.me.username;
    const cleanText = isGroup && botUsername
      ? text.replace(new RegExp(`@${botUsername}\\s*`, "g"), "").trim()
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
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/bot/commands.ts
git commit -m "feat: register paper airplane commands and update message routing"
```

---

### Task 5: Create cron cleanup endpoint

**Files:**
- Create: `src/app/api/cron/cleanup/route.ts`

This endpoint is called by Vercel Cron to clean up stale WAITING (>24h) and CHATTING (>72h inactive) states.

- [ ] **Step 1: Create directory and write `src/app/api/cron/cleanup/route.ts`**

```typescript
import { NextResponse } from "next/server";
import { kv } from "@vercel/kv";
import { getBot } from "@/bot";

const CRON_SECRET = () => process.env.CRON_SECRET ?? "";

export async function GET(req: Request) {
  // Verify cron secret
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${CRON_SECRET()}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let cleanedWaiting = 0;
  let cleanedChatting = 0;

  try {
    const bot = await getBot();
    const now = Date.now();

    // Scan for stale WAITING states (older than 24h)
    // We store a timestamp when setting state to waiting
    const waitingCursor = { cursor: 0 };
    do {
      const result = await kv.scan(waitingCursor.cursor, {
        match: "user:*:state",
        count: 100,
      });
      waitingCursor.cursor = result[0];
      const keys = result[1] as string[];

      for (const key of keys) {
        const state = await kv.get(key);
        if (state !== "waiting") continue;

        const tgId = parseInt(key.split(":")[1]);
        const setAt = (await kv.get(`user:${tgId}:state_set_at`)) as number | null;
        if (setAt && now - setAt > 24 * 60 * 60 * 1000) {
          await kv.del(
            `user:${tgId}:state`,
            `user:${tgId}:fly_msg`,
            `user:${tgId}:state_set_at`
          );
          try {
            await bot.api.sendMessage(tgId, "纸飞机超时未送达，已取消。");
          } catch { /* user may have blocked bot */ }
          cleanedWaiting++;
        }
      }
    } while (waitingCursor.cursor !== 0);

    // Scan for stale CHATTING states (no activity for 72h)
    const chattingCursor = { cursor: 0 };
    do {
      const result = await kv.scan(chattingCursor.cursor, {
        match: "user:*:state",
        count: 100,
      });
      chattingCursor.cursor = result[0];
      const keys = result[1] as string[];

      for (const key of keys) {
        const state = await kv.get(key);
        if (state !== "chatting") continue;

        const tgId = parseInt(key.split(":")[1]);
        const lastActive = (await kv.get(`user:${tgId}:last_active`)) as number | null;
        if (lastActive && now - lastActive > 72 * 60 * 60 * 1000) {
          const partnerId = (await kv.get(`user:${tgId}:partner`)) as number | null;
          await kv.del(
            `user:${tgId}:state`,
            `user:${tgId}:partner`,
            `user:${tgId}:last_active`
          );
          if (partnerId) {
            await kv.del(
              `user:${partnerId}:state`,
              `user:${partnerId}:partner`,
              `user:${partnerId}:last_active`
            );
            try {
              await bot.api.sendMessage(partnerId, "对话因长时间无活动已自动结束。");
            } catch { /* ignore */ }
          }
          try {
            await bot.api.sendMessage(tgId, "对话因长时间无活动已自动结束。");
          } catch { /* ignore */ }
          cleanedChatting++;
        }
      }
    } while (chattingCursor.cursor !== 0);

    return NextResponse.json({
      ok: true,
      cleanedWaiting,
      cleanedChatting,
    });
  } catch (error) {
    console.error("Cron cleanup error:", error);
    return NextResponse.json(
      { error: "cleanup failed", cleanedWaiting, cleanedChatting },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 2: Update KV wrapper and matching engine to track timestamps**

Add timestamp tracking to `src/lib/kv.ts`. Add these functions:

```typescript
export async function setStateWithTimestamp(tgId: number, state: UserState): Promise<void> {
  const pipeline = kv.pipeline();
  pipeline.set(`user:${tgId}:state`, state);
  if (state === "waiting") {
    pipeline.set(`user:${tgId}:state_set_at`, Date.now());
  }
  await pipeline.exec();
}

export async function updateLastActive(tgId: number): Promise<void> {
  await kv.set(`user:${tgId}:last_active`, Date.now());
}
```

Update `src/bot/matching.ts` to use `setStateWithTimestamp` instead of `setUserState` when entering `waiting` state, and call `updateLastActive` when relaying messages:

In `handleFly`, replace `await setUserState(tgId, "waiting")` with `await setStateWithTimestamp(tgId, "waiting")`.

In `relayMessage`, after successful send, add:
```typescript
import { setStateWithTimestamp, updateLastActive } from "@/lib/kv";
// ...
await updateLastActive(tgId);
await updateLastActive(partnerId);
```

- [ ] **Step 3: Add Vercel Cron config**

Create or update `vercel.json` at project root:

```json
{
  "crons": [
    {
      "path": "/api/cron/cleanup",
      "schedule": "0 * * * *"
    }
  ]
}
```

- [ ] **Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add src/app/api/cron/cleanup/route.ts src/lib/kv.ts src/bot/matching.ts vercel.json
git commit -m "feat: add cron cleanup endpoint for stale paper airplane states"
```

---

### Task 6: End-to-end manual test

**Files:** None

- [ ] **Step 1: Set up Vercel KV locally**

If not already done, link a Vercel KV store to the project and pull env vars:
```bash
vercel env pull .env.local
```

Or manually set `KV_REST_API_URL` and `KV_REST_API_TOKEN` in `.env.local`.

- [ ] **Step 2: Start dev server**

Run: `npm run dev`

- [ ] **Step 3: Test with two Telegram accounts (or one account + another chat)**

Test sequence:
1. Account A sends `/fly 你好，很高兴认识你`
2. Expected: "纸飞机已飞出，等待有缘人…" (queue was empty)
3. Account B sends `/fly 我是另一个朋友`
4. Expected: Both A and B get matched. A receives B's message, B receives A's message.
5. Both send text messages to each other via bot relay.
6. One sends `/end`, both get notified.

Also test:
- `/catch` when queue has entries
- `/status` in different states
- `/cancel` while waiting
- Sending text while IDLE (should fall through to AI if enabled)
- `/fly` without message text → usage prompt
- `/end` when not chatting → error message

- [ ] **Step 4: Commit any fixes if needed**

```bash
git add -u
git commit -m "fix: adjustments from manual testing"
```
