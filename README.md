# AI Gateway v2.0 - 多提供商多格式 AI 网关服务

基于 Cloudflare Workers 的统一 AI 网关服务，支持 **16 个主流 AI 提供商** 与 **OpenAI / Gemini / Claude** 三大协议之间的全双向转换（含实时 SSE 流式转换、Tool Calling、多模态图片与系统提示词）。

## 核心特性

- **16 个主流 AI 提供商**: 涵盖国际（OpenAI、Gemini、Claude、Mistral、Cohere、Groq、Perplexity、OpenRouter、xAI）与国内（DeepSeek、通义千问 Qwen、智谱 GLM、百度文心 ERNIE、月之暗面 Kimi、硅基流动 SiliconFlow、火山方舟豆包）。
- **全双向协议转换**: `openai` ↔ `gemini` ↔ `claude` 任意组合（含任意 OpenAI 兼容提供商）。
- **完整流式 SSE 转换**: 基于 Web `TransformStream`，支持全部 6 组跨格式流式输出与工具调用增量转换。
- **完整协议特性**: 支持 System Prompt、多模态图片（Base64 / URL）、Tool Calling（`tools` / `tool_calls` / `tool_result`）、`GET /v1/models` 透传、标准错误状态码保留。
- **Web 控制台 + Playground**: 首页自带提供商检索/过滤、cURL 一键生成以及在线测试 Playground。
- **无密钥存储 & CORS**: 仅透传请求方密钥，不存储任何凭证，默认支持跨域调用。

## 文档导航

- [所有支持的提供商详情](PROVIDERS.md) - 16 个提供商的端点、认证与默认模型一览
- [配置指南](CONFIG_GUIDE.md) - 如何通过修改配置添加新提供商
- [使用示例](EXAMPLES.md) - cURL、PowerShell、JavaScript、Python 实战示例
- [快速开始](QUICKSTART.md) - 5 分钟本地开发与部署指南

## URL 模式

```
/[格式]/[提供商]/[端点]
```

- `[格式]`: 客户端请求/响应格式（`openai`、`gemini`、`claude`）
- `[提供商]`: 目标提供商（如 `openai`、`gemini`、`claude`、`deepseek`、`qwen`、`openrouter` 等）
- `[端点]`: API 端点路径（跨格式调用时会自动映射到目标提供商对应端点）

### 内置网关端点

- `GET /` — Web 控制台与在线 Playground
- `GET /health` — 健康检查与版本信息
- `GET /api/providers` — 所有提供商、默认模型及端点 JSON 元数据

## 快速示例

### OpenAI 格式 → Claude（含流式转换）

```bash
curl https://your-gateway.workers.dev/openai/claude/v1/chat/completions \
  -H "Authorization: Bearer YOUR_CLAUDE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "claude-sonnet-4-20250514",
    "stream": true,
    "messages": [
      {"role": "system", "content": "你是一个简洁的助手"},
      {"role": "user", "content": "你好"}
    ]
  }'
```

### Claude 格式 → DeepSeek（跨格式调用 OpenAI 兼容提供商）

```bash
curl https://your-gateway.workers.dev/claude/deepseek/v1/messages \
  -H "x-api-key: YOUR_DEEPSEEK_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "deepseek-chat",
    "max_tokens": 1024,
    "messages": [{"role": "user", "content": "你好"}]
  }'
```

### OpenAI 格式 → Gemini

```bash
curl https://your-gateway.workers.dev/openai/gemini/v1/chat/completions \
  -H "Authorization: Bearer YOUR_GEMINI_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gemini-2.5-flash",
    "messages": [{"role": "user", "content": "你好"}]
  }'
```

## API 密钥传递方式

网关支持多种常见认证方式（自动适配目标提供商的认证要求）：

- `Authorization: Bearer YOUR_API_KEY`
- `x-api-key: YOUR_API_KEY`
- `x-goog-api-key: YOUR_API_KEY`
- `?key=YOUR_API_KEY`（兼容 Gemini SDK）

## 本地开发与测试

```bash
# 安装依赖
npm install

# 运行单元测试与集成测试
npm run test:run

# 启动本地开发服务 (http://127.0.0.1:8787)
npm run dev

# 部署到 Cloudflare Workers
npm run deploy
```

## 项目结构

```
ai-gateway/
├── src/
│   ├── index.js              # Worker 主入口（UI、/health、/api/providers、网关代理）
│   ├── config.js             # 16 个提供商配置、格式与默认模型
│   ├── router.js             # URL 路由解析与请求校验
│   ├── ui.js                 # Web 控制台与在线 Playground
│   ├── utils.js              # 公共工具与 ProviderError
│   ├── formats/              # 协议格式转换器
│   │   ├── index.js          # 格式注册表（按提供商 nativeFormat 分发）
│   │   ├── helpers.js        # 公共转换与 finish_reason 映射
│   │   ├── openai.js         # OpenAI ↔ Claude / Gemini
│   │   ├── gemini.js         # Gemini ↔ OpenAI / Claude
│   │   ├── claude.js         # Claude ↔ OpenAI / Gemini
│   │   └── stream.js         # 6 组跨格式 SSE 实时流转换器
│   └── providers/            # 上游提供商适配器
│       ├── index.js          # 适配器分发器
│       ├── base.js           # 公共上游错误解析与 URL 拼接
│       ├── openai.js         # OpenAI 及全部 OpenAI 兼容提供商适配器
│       ├── generic-openai.js # 兼容重导出
│       ├── gemini.js         # Google Gemini 适配器
│       └── claude.js         # Anthropic Claude 适配器
├── test/
│   ├── router.spec.js
│   ├── formats.spec.js
│   ├── stream.spec.js
│   └── gateway.spec.js
├── wrangler.jsonc
└── package.json
```

## 许可证

MIT
