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
