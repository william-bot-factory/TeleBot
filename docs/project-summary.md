# Telegram Bot 可行性验证 — 阶段工作总结

## 项目概述

基于 Next.js 15 (App Router) + grammY 构建 Telegram Bot，通过 Vercel 部署，使用 Webhook 方式接收和处理消息。目标是验证技术栈的可行性和完整链路。

## 技术栈

| 组件 | 技术 |
|------|------|
| 框架 | Next.js 15 (App Router) |
| Bot 库 | grammY |
| 语言 | TypeScript |
| 部署 | Vercel (Serverless) |
| 通信方式 | Webhook |

## 线上信息

| 项目 | 地址 |
|------|------|
| Bot | @Ocean_chips_bot |
| 线上地址 | https://tele-bot-test-sand.vercel.app |
| GitHub 仓库 | https://github.com/william-bot-factory/tele-bot |

## 已实现功能

| 功能 | 说明 | 状态 |
|------|------|------|
| `/start` | 欢迎消息 | 已验证 |
| `/help` | 显示可用命令 | 已验证 |
| `/ping` | 响应延迟测试 | 已验证 |
| `/demo` | 内联键盘演示 | 已验证 |
| 文本 Echo | 回复用户发送的任意文本 | 已验证 |

## 架构设计

```
用户 (Telegram)
  │
  ▼
Telegram API
  │
  ▼ POST /api/webhook
Next.js API Route (Vercel Serverless)
  │
  ▼ getBot().handleUpdate(body)
grammY Bot 实例
  │
  ▼ 匹配命令/文本处理器
命令处理函数
  │
  ▼ ctx.reply() / ctx.answerCallbackQuery()
Telegram API (回复用户)
```

### 项目结构

```
src/
├── app/
│   ├── api/webhook/route.ts    # Webhook 入口
│   ├── layout.tsx              # 根布局
│   └── page.tsx                # 状态页
└── bot/
    ├── index.ts                # Bot 延迟初始化
    └── commands.ts             # 命令处理器
scripts/
└── set-webhook.ts              # Webhook 注册脚本
```

## 实施过程中解决的技术问题

### 1. grammY `"next-js"` 适配器与 App Router 不兼容

**问题**: grammY 提供的 `"next-js"` 适配器是为 Pages Router (`pages/api/`) 设计的，期望 `(req, res)` 风格的参数，与 App Router 的 `Request`/`Response` 模式不兼容。

**解决**: 不使用 `webhookCallback()`，改为直接调用 `bot.handleUpdate(body)`，手动解析请求体。

### 2. BOT_TOKEN 导致构建失败

**问题**: Bot 在模块导入时立即读取 `process.env.BOT_TOKEN`，而 Vercel 构建时环境变量不存在，导致 `next build` 报错。

**解决**: 改为延迟初始化模式（lazy singleton），通过 `getBot()` 函数在第一次请求时才创建 Bot 实例。

### 3. grammY 要求先初始化 Bot 信息

**问题**: 部署后 Webhook 返回 500，错误信息 `Bot not initialized! Either call await bot.init()`。

**解决**: 在 `getBot()` 中调用 `await bot.init()` 让 grammY 从 Telegram API 获取 Bot 信息后再处理更新。

### 4. Vercel 环境变量配置

**问题**: 部署后 Webhook 报 `BOT_TOKEN is not set`，原因是 Vercel 项目未配置环境变量。

**解决**: 在 Vercel Settings → Environment Variables 中添加 `BOT_TOKEN` 和 `WEBHOOK_URL`，然后 Redeploy。

## 环境变量

| 变量 | 说明 | 来源 |
|------|------|------|
| `BOT_TOKEN` | Telegram Bot API Token | @BotFather |
| `WEBHOOK_URL` | Vercel 部署域名 | Vercel 控制台 |

## 部署流程

1. 代码推送到 GitHub → Vercel 自动部署
2. 在 Vercel Settings → Environment Variables 配置 `BOT_TOKEN` 和 `WEBHOOK_URL`
3. 首次部署后运行 `npm run set-webhook` 注册 Webhook
4. 后续推送代码会自动触发重新部署

## 开发命令

```bash
npm run dev          # 本地开发服务器
npm run build        # 生产构建
npm run start        # 启动生产服务器
npm run set-webhook  # 注册 Webhook（部署后执行一次）
npx tsc --noEmit     # TypeScript 类型检查
```

## 提交记录

| Commit | 说明 |
|--------|------|
| `75ddb7d` | 初始化 Next.js 项目 |
| `766ada5` | 添加 Bot 核心和命令处理器 |
| `9ede42d` | 添加 Webhook 路由、状态页、Webhook 注册脚本 |
| `9187bb6` | 修复：await bot.init() 初始化 |
| `b2898bb` | 添加 CLAUDE.md |
| `2972950` | 更新 CLAUDE.md 补充实施经验 |

## 结论

**可行性验证通过。** Next.js App Router + grammY + Vercel 的技术栈可以正常工作，Webhook 消息链路完整，Bot 命令响应正常。
