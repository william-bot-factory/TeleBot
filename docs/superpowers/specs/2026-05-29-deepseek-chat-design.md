# DeepSeek AI 对话集成设计

## 目标

在现有 Telegram Bot 中集成 DeepSeek 大模型，实现多轮 AI 对话功能。

## 方案

使用 `fetch` 直接调用 DeepSeek API（OpenAI 兼容格式），零额外依赖。

## 环境变量

| 变量 | 用途 | 默认值 |
|------|------|--------|
| `DEEPSEEK_API_KEY` | DeepSeek API 密钥 | 无（必填） |
| `DEEPSEEK_MODEL` | 模型名称 | `deepseek-v4` |
| `DEEPSEEK_BASE_URL` | API 地址 | `https://api.deepseek.com` |

## 新增模块

### `src/bot/deepseek.ts` — DeepSeek 客户端

- `chat(messages)` — 发送消息数组到 `/v1/chat/completions`，返回 AI 回复文本
- 读取环境变量配置
- 内置 system prompt："你是一个友好的 Telegram 助手"
- 请求超时 30 秒

### `src/bot/conversation.ts` — 对话历史管理

- `MemoryStore` 类，内部 `Map<chatId, Message[]>`
- `getHistory(chatId)` — 获取对话历史
- `pushMessage(chatId, role, content)` — 追加消息
- `clearHistory(chatId)` — 清除历史
- 最大保留 20 轮对话（40 条消息），超出自动裁剪最旧的消息

## 修改模块

### `src/bot/commands.ts`

**新增命令：**
- `/new` — 清除当前聊天对话历史，开始新对话

**修改消息处理：**
- **私聊**：所有非命令文本消息直接发给 DeepSeek
- **群聊**：仅 `@bot` 提及或回复机器人消息时触发 AI 对话
- 调用流程：记录用户消息 → 调用 DeepSeek → 记录 AI 回复 → 发送给用户

**更新 `/help` 命令**，新增 `/new` 说明。

## 数据流

```
用户消息 → grammY handler
  ├─ 私聊：直接触发
  └─ 群聊：检查 @bot 或回复 → 触发
       ↓
  conversation.getHistory(chatId)
  conversation.pushMessage(chatId, "user", text)
  deepseek.chat(messages)
  conversation.pushMessage(chatId, "assistant", reply)
  ctx.reply(reply)
```

## 错误处理

- API 调用失败：回复用户 "AI 服务暂时不可用，请稍后再试"
- 请求超时 30 秒
- 所有错误记入 `console.error`

## 不做的事

- 不做持久化存储（内存 Map，重启丢失）
- 不做流式输出（Telegram API 本身不支持流式消息）
- 不做多模型切换
