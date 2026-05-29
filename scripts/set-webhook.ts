import "dotenv/config";

const token = process.env.BOT_TOKEN;
const webhookUrl = process.env.WEBHOOK_URL;

if (!token || !webhookUrl) {
  console.error("Missing BOT_TOKEN or WEBHOOK_URL in environment");
  process.exit(1);
}

const url = `https://api.telegram.org/bot${token}/setWebhook`;

async function setWebhook() {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: `${webhookUrl}/api/webhook` }),
  });
  const data = await res.json();
  if (data.ok) {
    console.log("Webhook set successfully:", data.description);
  } else {
    console.error("Failed to set webhook:", data);
    process.exit(1);
  }
}

setWebhook();
