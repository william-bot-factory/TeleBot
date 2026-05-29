import { getBot } from "@/bot";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const bot = await getBot();
    await bot.handleUpdate(body);
    return new Response("OK", { status: 200 });
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response("Error processing update", { status: 500 });
  }
}
