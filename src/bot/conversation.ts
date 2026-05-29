export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

const MAX_MESSAGES = 40; // 20 轮对话

export class MemoryStore {
  private histories = new Map<number, Message[]>();
  private aiEnabled = new Map<number, boolean>();

  isAiEnabled(chatId: number): boolean {
    return this.aiEnabled.get(chatId) ?? false;
  }

  toggleAi(chatId: number): boolean {
    const next = !this.isAiEnabled(chatId);
    this.aiEnabled.set(chatId, next);
    return next;
  }

  getHistory(chatId: number): Message[] {
    return this.histories.get(chatId)?.slice() ?? [];
  }

  pushMessage(chatId: number, role: "user" | "assistant", content: string): void {
    let history = this.histories.get(chatId);
    if (!history) {
      history = [];
      this.histories.set(chatId, history);
    }
    history.push({ role, content });
    if (history.length > MAX_MESSAGES) {
      history.splice(0, history.length - MAX_MESSAGES);
    }
  }

  clearHistory(chatId: number): void {
    this.histories.delete(chatId);
  }
}

export const memoryStore = new MemoryStore();
