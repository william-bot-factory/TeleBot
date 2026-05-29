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

    console.log(`[chat] type=${ctx.chat.type} text="${text}" entities=${JSON.stringify(ctx.message.entities)} botId=${ctx.me.id} botUsername=${ctx.me.username}`);

    // 群聊中：只有 @bot 提及或回复机器人消息时才触发
    if (isGroup) {
      const botUsername = ctx.me.username;
      const mentioned = ctx.message.entities?.some((e) => {
        if (e.type === "mention" && botUsername) {
          const mentionText = text.substring(e.offset, e.offset + e.length);
          console.log(`[mention] entity="${mentionText}" expected="@${botUsername}" match=${mentionText === `@${botUsername}`}`);
          return mentionText === `@${botUsername}`;
        }
        if (e.type === "text_mention") {
          return e.user?.id === ctx.me.id;
        }
        return false;
      });
      const isReplyToBot =
        ctx.message.reply_to_message?.from?.id === ctx.me.id;

      console.log(`[group] mentioned=${mentioned} isReplyToBot=${isReplyToBot}`);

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
