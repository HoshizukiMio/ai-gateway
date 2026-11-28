# 支持的 AI 提供商列表（共 16 个）

AI Gateway v2.0 现已支持 **16 个主流 AI 提供商**，全部支持 OpenAI / Gemini / Claude 任意格式（含流式 SSE）互通。

## 国际提供商（9 个）

| Key | 名称 | 原生格式 | Base URL | 默认模型 |
|---|---|---|---|---|
| `openai` | OpenAI | `openai` | `https://api.openai.com` | `gpt-4o-mini` |
| `gemini` | Google Gemini | `gemini` | `https://generativelanguage.googleapis.com` | `gemini-2.5-flash` |
| `claude` | Anthropic Claude | `claude` | `https://api.anthropic.com` | `claude-sonnet-4-20250514` |
| `mistral` | Mistral AI | `openai` | `https://api.mistral.ai` | `mistral-small-latest` |
| `cohere` | Cohere | `openai` | `https://api.cohere.com/compatibility` | `command-a-03-2025` |
| `groq` | Groq | `openai` | `https://api.groq.com/openai` | `llama-3.3-70b-versatile` |
| `perplexity` | Perplexity AI | `openai` | `https://api.perplexity.ai` | `sonar` |
| `openrouter` | OpenRouter | `openai` | `https://openrouter.ai/api` | `openai/gpt-4o-mini` |
| `xai` | xAI (Grok) | `openai` | `https://api.x.ai` | `grok-3-mini` |

## 国内提供商（7 个）

| Key | 名称 | 原生格式 | Base URL | 默认模型 |
|---|---|---|---|---|
| `deepseek` | DeepSeek | `openai` | `https://api.deepseek.com` | `deepseek-chat` |
| `qwen` | 阿里云通义千问 (Qwen) | `openai` | `https://dashscope.aliyuncs.com/compatible-mode` | `qwen-plus` |
| `glm` | 智谱AI (GLM) | `openai` | `https://open.bigmodel.cn/api/paas` | `glm-4-flash` |
| `ernie` | 百度文心一言 (ERNIE) | `openai` | `https://qianfan.baidubce.com` | `ernie-4.5-turbo-128k` |
| `moonshot` | 月之暗面 (Kimi / Moonshot) | `openai` | `https://api.moonshot.cn` | `moonshot-v1-8k` |
| `siliconflow` | 硅基流动 (SiliconFlow) | `openai` | `https://api.siliconflow.cn` | `Qwen/Qwen2.5-7B-Instruct` |
| `volcengine` | 火山方舟 (豆包 / Doubao) | `openai` | `https://ark.cn-beijing.volces.com/api` | `doubao-1-5-pro-32k-250115` |

> 可通过网关接口 `GET /api/providers` 获取上述配置的实时 JSON。

## 常见调用示例

### OpenAI 兼容格式调用任意提供商

只需修改 URL 中的 `[提供商]` 与请求体中的 `model`：

```bash
# OpenRouter
curl http://127.0.0.1:8787/openai/openrouter/v1/chat/completions \
  -H "Authorization: Bearer YOUR_OPENROUTER_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"openai/gpt-4o-mini","messages":[{"role":"user","content":"Hello"}]}'

# xAI Grok
curl http://127.0.0.1:8787/openai/xai/v1/chat/completions \
  -H "Authorization: Bearer YOUR_XAI_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"grok-3-mini","messages":[{"role":"user","content":"Hello"}]}'

# 月之暗面 Kimi
curl http://127.0.0.1:8787/openai/moonshot/v1/chat/completions \
  -H "Authorization: Bearer YOUR_MOONSHOT_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"moonshot-v1-8k","messages":[{"role":"user","content":"你好"}]}'

# 硅基流动 SiliconFlow
curl http://127.0.0.1:8787/openai/siliconflow/v1/chat/completions \
  -H "Authorization: Bearer YOUR_SILICONFLOW_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"Qwen/Qwen2.5-7B-Instruct","messages":[{"role":"user","content":"你好"}]}'

# 火山方舟豆包（标准 /v1/chat/completions 会自动重写为 /v3/chat/completions）
curl http://127.0.0.1:8787/openai/volcengine/v1/chat/completions \
  -H "Authorization: Bearer YOUR_ARK_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"doubao-1-5-pro-32k-250115","messages":[{"role":"user","content":"你好"}]}'
```

### 跨格式调用示例

```bash
# 使用 Gemini 格式调用 DeepSeek
curl http://127.0.0.1:8787/gemini/deepseek/v1beta/generateContent \
  -H "Authorization: Bearer YOUR_DEEPSEEK_KEY" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"parts":[{"text":"你好"}]}]}'

# 使用 Claude 格式调用 Qwen
curl http://127.0.0.1:8787/claude/qwen/v1/messages \
  -H "x-api-key: YOUR_QWEN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"qwen-plus","max_tokens":1024,"messages":[{"role":"user","content":"你好"}]}'
```
