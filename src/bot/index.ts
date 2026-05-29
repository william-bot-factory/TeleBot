import { Bot, webhookCallback } from "grammy";
import { registerCommands } from "./commands";

const token = process.env.BOT_TOKEN;
if (!token) {
  throw new Error("BOT_TOKEN environment variable is not set");
}

const bot = new Bot(token);
registerCommands(bot);

export const handleUpdate = webhookCallback(bot, "next-js");
export default bot;
