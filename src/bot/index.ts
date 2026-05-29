import { Bot } from "grammy";
import { registerCommands } from "./commands";

let _bot: Bot | null = null;

export async function getBot(): Promise<Bot> {
  if (!_bot) {
    const token = process.env.BOT_TOKEN;
    if (!token) {
      throw new Error("BOT_TOKEN environment variable is not set");
    }
    _bot = new Bot(token);
    await _bot.init();
    registerCommands(_bot);
  }
  return _bot;
}
