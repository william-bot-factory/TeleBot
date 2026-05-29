import type { Message } from "./conversation";

const DEEPSEEK_API_KEY = () => process.env.DEEPSEEK_API_KEY ?? "";
const DEEPSEEK_BASE_URL = () => process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com";
const DEEPSEEK_MODEL = () => process.env.DEEPSEEK_MODEL ?? "deepseek-v4-flash";

const SYSTEM_PROMPT = "你是一个友好的 Telegram 助手。用简洁自然的中文回复。";
const TIMEOUT_MS = 30_000;

interface ChatCompletionResponse {
  choices: { message: { content: string } }[];
}

export async function chat(userMessages: Message[]): Promise<string> {
  const apiKey = DEEPSEEK_API_KEY();
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is not set");
  }

  const messages: Message[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...userMessages,
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(`${DEEPSEEK_BASE_URL()}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL(),
        messages,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`DeepSeek API error: ${res.status} ${text}`);
    }

    const data = (await res.json()) as ChatCompletionResponse;
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("DeepSeek API returned an empty response");
    }
    return content;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(`DeepSeek API request timed out after ${TIMEOUT_MS}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
