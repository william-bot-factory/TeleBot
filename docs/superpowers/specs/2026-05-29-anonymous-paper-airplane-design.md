# Anonymous Paper Airplane — Design Spec

## Overview

An anonymous messaging feature ("paper airplane") for the Telegram Bot. Users send a message into the void, the system randomly delivers it to another user, and the recipient can reply to start a multi-round anonymous conversation.

## Mode

**Global random matching + asynchronous delivery.** No topic tags, no preference matching. Messages are delivered to any active user in the pool.

## User State Machine

Each user is in exactly one state at a time:

```
IDLE ──(/fly <msg>)──→ WAITING ──(matched)──→ CHATTING
  │                       │                       │
  │──(/catch)──→ CHATTING │──(/cancel)──→ IDLE    │──(/end)──→ IDLE
                          │
                          └──(matched by other's /fly or /catch)──→ CHATTING
```

## KV Data Model

| Key | Type | Purpose |
|-----|------|---------|
| `user:{tgId}:state` | String (`idle`/`waiting`/`chatting`) | Current user state |
| `user:{tgId}:partner` | String | Partner's Telegram user ID during chat |
| `user:{tgId}:fly_msg` | String | Pending paper airplane message content |
| `fly_queue` | List | FIFO queue of waiting user IDs |

## Commands

| Command | Required State | Behavior |
|---------|---------------|----------|
| `/fly <message>` | IDLE | Store message, set state to WAITING, enqueue, attempt immediate match. If no match: reply "纸飞机已飞出，等待有缘人…" |
| `/catch` | IDLE | Dequeue a waiting user and deliver their paper airplane. Empty queue: reply "暂时没有纸飞机，稍后再来试试吧" |
| `/end` | CHATTING | End conversation for both parties, return both to IDLE, notify partner |
| `/status` | any | Show current state, queue depth |
| `/cancel` | WAITING | Cancel pending paper airplane, return to IDLE |

## Message Routing

- **CHATTING state + plain text:** Forward to partner via bot relay (both sides anonymous). Format: "✉️ {text}", sender gets "已送达 ✓".
- **IDLE/WAITING state + plain text:** Prompt user to use `/fly` or `/catch`.
- **AI coexistence:** If user is IDLE and AI is enabled, DeepSeek handles the message. If user is CHATTING, paper airplane takes priority.

## Matching Algorithm

```
tryMatch(userId):
  while fly_queue is not empty:
    otherId = dequeue from fly_queue head
    if otherId == userId: skip
    if get(user:{otherId}:state) != "waiting": skip
    // Valid match found
    set user:{otherId}:partner = userId, state = chatting
    set user:{userId}:partner = otherId, state = chatting
    send otherId's fly_msg to userId
    notify userId: "已找到一位匿名朋友"
    return

  // No match found
  enqueue userId to fly_queue tail
  notify userId: "纸飞机已飞出，等待有缘人…"
```

## Edge Cases

| Case | Handling |
|------|----------|
| `/fly` while WAITING | Prompt: "你已有一架纸飞机在飞，先 /cancel 或等待匹配" |
| `/fly` while CHATTING | Prompt: "你正在对话中，先 /end 结束当前对话" |
| `/catch` while not IDLE | Same guards as /fly |
| Partner blocks/stops bot | Next message from active user detects missing partner, notify "对方已离开" |
| Non-text media (photo, sticker) | Reply: "纸飞机暂只支持文字消息" |
| Self-match prevention | Skip own ID when iterating queue |

## Cleanup (Vercel Cron)

- **Stale WAITING** (>24h): auto-cancel, notify user "纸飞机超时未送达，已取消"
- **Stale CHATTING** (>72h inactive): auto-end, notify both parties
- Cron endpoint: `GET /api/cron/cleanup`, secured via `CRON_SECRET` env var

## File Changes

```
src/
  bot/
    matching.ts          # NEW: matching engine (state, match, relay)
    commands.ts          # MODIFY: register /fly, /catch, /end, /status, /cancel
  lib/
    kv.ts                # NEW: Vercel KV wrapper (state ops, queue ops)
  app/
    api/cron/cleanup/
      route.ts           # NEW: cron cleanup endpoint
```

## New Dependency

- `@vercel/kv` — Vercel KV (Redis) SDK

## New Environment Variables

| Variable | Source |
|----------|--------|
| `KV_REST_API_URL` | Auto-injected by Vercel KV |
| `KV_REST_API_TOKEN` | Auto-injected by Vercel KV |
| `CRON_SECRET` | Manual, for securing cron endpoint |

## Out of Scope

- Image/sticker/file forwarding
- Content moderation / reporting
- User reputation or rating system
- Topic tags or preference matching
- Rate limiting (beyond Vercel KV natural limits)
