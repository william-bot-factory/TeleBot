import type { Api, RawApi } from "grammy";
import {
  getUserState,
  setUserState,
  setStateWithTimestamp,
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
  updateLastActive,
} from "@/lib/kv";

// ---------------------------------------------------------------------------
// Internal helper — try to find a valid match from the queue
// ---------------------------------------------------------------------------

async function tryMatchFromQueue(
  userId: number
): Promise<number | null> {
  // Drain the queue until we find a valid candidate
  while (true) {
    const candidateId = await dequeue();
    if (candidateId === null) {
      // Queue is empty
      return null;
    }
    // Skip self
    if (candidateId === userId) {
      continue;
    }
    // Skip users who are no longer in "waiting" state (e.g. cancelled)
    const candidateState = await getUserState(candidateId);
    if (candidateState !== "waiting") {
      continue;
    }
    // Valid match found
    return candidateId;
  }
}

// ---------------------------------------------------------------------------
// Wire up a bidirectional partnership between two users
// ---------------------------------------------------------------------------

async function wireUpPartners(
  userA: number,
  userB: number
): Promise<void> {
  await setPartner(userA, userB);
  await setPartner(userB, userA);
  await setUserState(userA, "chatting");
  await setUserState(userB, "chatting");
}

// ---------------------------------------------------------------------------
// handleFly — send out a paper airplane with a message
// ---------------------------------------------------------------------------

export async function handleFly(
  api: Api<RawApi>,
  tgId: number,
  message: string
): Promise<{ reply: string }> {
  // Store the fly message and set state to waiting
  await setFlyMessage(tgId, message);
  await setStateWithTimestamp(tgId, "waiting");

  // Try to find a match from the queue
  const otherId = await tryMatchFromQueue(tgId);

  if (otherId !== null) {
    // Match found — wire up partnership
    await wireUpPartners(tgId, otherId);

    // Send other's fly message to tgId
    const otherMsg = await getFlyMessage(otherId);
    await api.sendMessage(
      tgId,
      `✉️ 你收到了一架纸飞机：\n\n${otherMsg ?? ""}`
    );

    // Send tgId's message to otherId
    await api.sendMessage(
      otherId,
      `✉️ 你的纸飞机被接收了！\n\n${message}`
    );

    // Clean up both fly messages
    await removeFlyMessage(tgId);
    await removeFlyMessage(otherId);

    return {
      reply: "已找到一位匿名朋友，你们可以开始聊天了！发 /end 结束对话。",
    };
  }

  // No match — enqueue and wait
  await enqueue(tgId);
  return { reply: "纸飞机已飞出，等待有缘人…" };
}

// ---------------------------------------------------------------------------
// handleCatch — catch a paper airplane from the queue
// ---------------------------------------------------------------------------

export async function handleCatch(
  api: Api<RawApi>,
  tgId: number
): Promise<{ reply: string }> {
  // Try to find a match from the queue
  const otherId = await tryMatchFromQueue(tgId);

  if (otherId !== null) {
    // Match found — wire up partnership
    await wireUpPartners(tgId, otherId);

    // Send other's fly message to tgId
    const otherMsg = await getFlyMessage(otherId);
    await api.sendMessage(
      tgId,
      `✉️ 你收到了一架纸飞机：\n\n${otherMsg ?? ""}`
    );

    // Notify otherId that their airplane was caught
    await api.sendMessage(
      otherId,
      "你的纸飞机被接收了！你们可以开始聊天了。发 /end 结束对话。"
    );

    // Clean up other's fly message
    await removeFlyMessage(otherId);

    return {
      reply: "已找到一位匿名朋友，你们可以开始聊天了！发 /end 结束对话。",
    };
  }

  return { reply: "暂时没有纸飞机，稍后再来试试吧 📭" };
}

// ---------------------------------------------------------------------------
// handleEnd — end the current conversation
// ---------------------------------------------------------------------------

export async function handleEnd(
  api: Api<RawApi>,
  tgId: number
): Promise<{ reply: string }> {
  const partnerId = await getPartner(tgId);

  if (partnerId === null) {
    await clearUser(tgId);
    return { reply: "对话已结束。" };
  }

  // Clear both sides
  await clearUser(tgId);
  await clearUser(partnerId);

  // Try to notify the partner (may have blocked the bot)
  try {
    await api.sendMessage(partnerId, "对方已结束对话。");
  } catch {
    // Partner may have blocked the bot — ignore
  }

  return { reply: "对话已结束。" };
}

// ---------------------------------------------------------------------------
// handleCancel — cancel a pending paper airplane
// ---------------------------------------------------------------------------

export async function handleCancel(
  tgId: number
): Promise<{ reply: string }> {
  await clearUser(tgId);
  // Note: user's ID may still be in fly_queue but will be skipped
  // when dequeued because their state will no longer be "waiting"
  return { reply: "纸飞机已取消。" };
}

// ---------------------------------------------------------------------------
// handleStatus — show current user status and queue size
// ---------------------------------------------------------------------------

export async function handleStatus(
  tgId: number
): Promise<{ reply: string }> {
  const state = await getUserState(tgId);
  const queueSize = await getQueueSize();

  const stateLabels: Record<string, string> = {
    idle: "空闲",
    waiting: "等待中（纸飞机已飞出）",
    chatting: "匿名对话中",
  };

  const label = stateLabels[state] ?? state;
  let reply = `状态：${label}\n待投递纸飞机：${queueSize}`;

  if (state === "chatting") {
    reply += "\n发 /end 结束对话";
  }

  return { reply };
}

// ---------------------------------------------------------------------------
// relayMessage — relay a chat message to the partner
// ---------------------------------------------------------------------------

export async function relayMessage(
  api: Api<RawApi>,
  tgId: number,
  text: string
): Promise<{ reply: string } | null> {
  const partnerId = await getPartner(tgId);

  if (partnerId === null) {
    await clearUser(tgId);
    return { reply: "对方已离开，对话已结束。" };
  }

  try {
    await api.sendMessage(partnerId, `✉️ ${text}`);
  } catch {
    // Partner may have blocked the bot
    await clearUser(tgId);
    await clearUser(partnerId);
    return { reply: "对方已离开，对话已结束。" };
  }

  await updateLastActive(tgId);
  await updateLastActive(partnerId);
  return { reply: "已送达 ✓" };
}
