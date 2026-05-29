import { NextResponse } from "next/server";
import { Redis } from "@upstash/redis";
import { getBot } from "@/bot";
import { scanKeys, getUserState, clearUser, getPartner } from "@/lib/kv";

// ---------------------------------------------------------------------------
// Lazy-initialized Redis client (same pattern as kv.ts)
// ---------------------------------------------------------------------------

let _redis: Redis | null = null;

function getRedis(): Redis {
  if (!_redis) {
    const url = process.env.KV_REST_API_URL;
    const token = process.env.KV_REST_API_TOKEN;
    if (!url || !token) {
      throw new Error("Missing KV_REST_API_URL / KV_REST_API_TOKEN env vars");
    }
    _redis = new Redis({ url, token });
  }
  return _redis;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Extract numeric tgId from a key like "user:12345:state" */
function extractTgId(key: string): number | null {
  const match = key.match(/^user:(\d+):state$/);
  return match ? Number(match[1]) : null;
}

// ---------------------------------------------------------------------------
// GET /api/cron/cleanup  — called by Vercel Cron every hour
// ---------------------------------------------------------------------------

export async function GET(request: Request): Promise<NextResponse> {
  // ── Verify CRON_SECRET ──────────────────────────────────────────────────
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET not configured" },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  const ONE_HOUR_MS = 60 * 60 * 1000;
  const TWENTY_FOUR_HOURS_MS = 24 * ONE_HOUR_MS;
  const SEVENTY_TWO_HOURS_MS = 72 * ONE_HOUR_MS;

  let cleanedWaiting = 0;
  let cleanedChatting = 0;

  try {
    const redis = getRedis();
    const bot = await getBot();

    // ── Scan all user state keys ─────────────────────────────────────────
    const stateKeys = await scanKeys("user:*:state");

    // Deduplicate tgIds (a user should only have one state key)
    const tgIds = new Set<number>();
    for (const key of stateKeys) {
      const id = extractTgId(key);
      if (id !== null) tgIds.add(id);
    }

    for (const tgId of tgIds) {
      const state = await getUserState(tgId);

      if (state === "waiting") {
        // Check state_set_at timestamp
        const setAt = await redis.get<number>(`user:${tgId}:state_set_at`);
        if (setAt !== null && now - Number(setAt) > TWENTY_FOUR_HOURS_MS) {
          await clearUser(tgId);
          cleanedWaiting++;
          try {
            await bot.api.sendMessage(
              tgId,
              "纸飞机超时未送达，已取消。"
            );
          } catch {
            // User may have blocked the bot; silently ignore
          }
        }
      } else if (state === "chatting") {
        // Check last_active timestamp
        const lastActive = await redis.get<number>(
          `user:${tgId}:last_active`
        );
        if (
          lastActive !== null &&
          now - Number(lastActive) > SEVENTY_TWO_HOURS_MS
        ) {
          const partnerId = await getPartner(tgId);

          // Clear both parties
          await clearUser(tgId);
          if (partnerId !== null) {
            await clearUser(partnerId);
          }
          cleanedChatting++;

          // Notify both users
          const notice = "对话因长时间无活动已自动结束。";
          for (const uid of [tgId, partnerId]) {
            if (uid !== null) {
              try {
                await bot.api.sendMessage(uid, notice);
              } catch {
                // Silently ignore send failures
              }
            }
          }
        }
      }
    }

    return NextResponse.json({ ok: true, cleanedWaiting, cleanedChatting });
  } catch (err) {
    console.error("[cron/cleanup] Error:", err);
    return NextResponse.json(
      { ok: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
