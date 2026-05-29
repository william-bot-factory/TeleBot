import type { Bot } from "grammy";
import { InlineKeyboard } from "grammy";
import { chat } from "./deepseek";
import { memoryStore } from "./conversation";
import { getUserState } from "@/lib/kv";
import {
  handleFly,
  handleCatch,
  handleEnd,
  handleCancel,
  handleStatus,
  relayMessage,
} from "./matching";

export function registerCommands(bot: Bot) {
  bot.command("start", async (ctx) => {
    await ctx.reply(
      "Hello! I'm a Telegram Bot with DeepSeek AI.\n\nUse /help to see available commands."
    );
  });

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

  bot.command("ai", async (ctx) => {
    const chatId = ctx.chat.id;
    const enabled = memoryStore.toggleAi(chatId);
    await ctx.reply(enabled ? "AI 回复已开启" : "AI 回复已关闭");
  });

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

    // AI routing (falls through if IDLE or group chat)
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
}
