import { Redis } from "@upstash/redis";

// ---------------------------------------------------------------------------
// Lazy-initialized Redis client
// Env vars are read at call time (not import time) so `next build` succeeds
// without KV_REST_API_URL / KV_REST_API_TOKEN set.
// ---------------------------------------------------------------------------

let _redis: Redis | null = null;

function getRedis(): Redis {
  if (!_redis) {
    const url = process.env.KV_REST_API_URL;
    const token = process.env.KV_REST_API_TOKEN;
    if (!url || !token) {
      throw new Error(
        "KV_REST_API_URL and KV_REST_API_TOKEN must be set"
      );
    }
    _redis = new Redis({ url, token });
  }
  return _redis;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type UserState = "idle" | "waiting" | "chatting";

// ---------------------------------------------------------------------------
// Key helpers
// ---------------------------------------------------------------------------

const stateKey = (tgId: number) => `user:${tgId}:state`;
const partnerKey = (tgId: number) => `user:${tgId}:partner`;
const flyMsgKey = (tgId: number) => `user:${tgId}:fly_msg`;
const stateSetAtKey = (tgId: number) => `user:${tgId}:state_set_at`;
const lastActiveKey = (tgId: number) => `user:${tgId}:last_active`;

const QUEUE_KEY = "fly_queue";

// ---------------------------------------------------------------------------
// User state
// ---------------------------------------------------------------------------

export async function getUserState(tgId: number): Promise<UserState> {
  const redis = getRedis();
  const val = await redis.get<string>(stateKey(tgId));
  if (val === "idle" || val === "waiting" || val === "chatting") {
    return val;
  }
  return "idle";
}

export async function setUserState(
  tgId: number,
  state: UserState
): Promise<void> {
  const redis = getRedis();
  await redis.set(stateKey(tgId), state);
}

// ---------------------------------------------------------------------------
// Partner
// ---------------------------------------------------------------------------

export async function getPartner(tgId: number): Promise<number | null> {
  const redis = getRedis();
  const val = await redis.get<number>(partnerKey(tgId));
  if (val === null) return null;
  return Number(val);
}

export async function setPartner(
  tgId: number,
  partnerId: number
): Promise<void> {
  const redis = getRedis();
  await redis.set(partnerKey(tgId), partnerId);
}

export async function removePartner(tgId: number): Promise<void> {
  const redis = getRedis();
  await redis.del(partnerKey(tgId));
}

// ---------------------------------------------------------------------------
// Fly message (the anonymous message attached to a paper airplane)
// ---------------------------------------------------------------------------

export async function getFlyMessage(tgId: number): Promise<string | null> {
  const redis = getRedis();
  return redis.get<string>(flyMsgKey(tgId));
}

export async function setFlyMessage(
  tgId: number,
  msg: string
): Promise<void> {
  const redis = getRedis();
  await redis.set(flyMsgKey(tgId), msg);
}

export async function removeFlyMessage(tgId: number): Promise<void> {
  const redis = getRedis();
  await redis.del(flyMsgKey(tgId));
}

// ---------------------------------------------------------------------------
// Queue operations (Redis list "fly_queue")
// ---------------------------------------------------------------------------

export async function enqueue(userId: number): Promise<number> {
  const redis = getRedis();
  return redis.rpush(QUEUE_KEY, userId);
}

export async function dequeue(): Promise<number | null> {
  const redis = getRedis();
  const val = await redis.lpop(QUEUE_KEY);
  if (val === null) return null;
  return Number(val);
}

export async function getQueueSize(): Promise<number> {
  const redis = getRedis();
  return redis.llen(QUEUE_KEY);
}

// ---------------------------------------------------------------------------
// Cleanup helper
// ---------------------------------------------------------------------------

export async function clearUser(tgId: number): Promise<void> {
  const redis = getRedis();
  await redis.del(
    stateKey(tgId),
    partnerKey(tgId),
    flyMsgKey(tgId),
    stateSetAtKey(tgId),
    lastActiveKey(tgId)
  );
}

// ---------------------------------------------------------------------------
// State with timestamp (for waiting-timeout logic in cron)
// ---------------------------------------------------------------------------

export async function setStateWithTimestamp(
  tgId: number,
  state: UserState
): Promise<void> {
  const redis = getRedis();
  await redis.set(stateKey(tgId), state);
  if (state === "waiting") {
    await redis.set(stateSetAtKey(tgId), Date.now());
  }
}

// ---------------------------------------------------------------------------
// Last active timestamp
// ---------------------------------------------------------------------------

export async function updateLastActive(tgId: number): Promise<void> {
  const redis = getRedis();
  await redis.set(lastActiveKey(tgId), Date.now());
}

// ---------------------------------------------------------------------------
// SCAN — iterate all keys matching a pattern (used by cron cleanup)
// ---------------------------------------------------------------------------

export async function scanKeys(pattern: string): Promise<string[]> {
  const redis = getRedis();
  const allKeys: string[] = [];
  let cursor = 0;

  do {
    const result = await redis.scan(cursor, { match: pattern, count: 200 });
    cursor = Number(result[0]);
    allKeys.push(...result[1]);
  } while (cursor !== 0);

  return allKeys;
}
