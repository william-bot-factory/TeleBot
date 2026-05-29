import { Bot } from "grammy";
import { registerCommands } from "./commands";

let _bot: Bot | null = null;

export function getBot(): Bot {
  if (!_bot) {
    const token = process.env.BOT_TOKEN;
    if (!token) {
      throw new Error("BOT_TOKEN environment variable is not set");
    }
    _bot = new Bot(token);
    registerCommands(_bot);
  }
  return _bot;
}
