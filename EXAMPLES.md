# Example Usage - AI Gateway v2.0

Practical examples for calling AI Gateway v2.0 across protocols, streaming, tool calling, and models listing.

## Prerequisites

- Local dev server: `npm run dev` (`http://127.0.0.1:8787`)
- Or deployed Cloudflare Worker URL

## 1. OpenAI → OpenAI

```bash
curl http://127.0.0.1:8787/openai/openai/v1/chat/completions \
  -H "Authorization: Bearer $OPENAI_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "messages": [{"role": "user", "content": "What is 2+2?"}]
  }'
```

## 2. OpenAI → Gemini (Non-streaming & Streaming SSE)

```bash
curl http://127.0.0.1:8787/openai/gemini/v1/chat/completions \
  -H "Authorization: Bearer $GEMINI_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gemini-2.5-flash",
    "stream": true,
    "messages": [
      {"role": "system", "content": "Answer concisely."},
      {"role": "user", "content": "解释什么是人工智能"}
    ]
  }'
```

## 3. OpenAI → Claude (with Tool Calling)

```bash
curl http://127.0.0.1:8787/openai/claude/v1/chat/completions \
  -H "Authorization: Bearer $CLAUDE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "claude-sonnet-4-20250514",
    "messages": [{"role": "user", "content": "What is the weather in Tokyo?"}],
    "tools": [{
      "type": "function",
      "function": {
        "name": "get_weather",
        "description": "Get weather for a city",
        "parameters": {
          "type": "object",
          "properties": {"city": {"type": "string"}},
          "required": ["city"]
        }
      }
    }]
  }'
```

## 4. Claude → DeepSeek (Cross-Format on OpenAI-Compatible Provider)

```bash
curl http://127.0.0.1:8787/claude/deepseek/v1/messages \
  -H "x-api-key: $DEEPSEEK_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "deepseek-chat",
    "max_tokens": 1024,
    "messages": [{"role": "user", "content": "Write a haiku about coding"}]
  }'
```

## 5. List Models (`GET /v1/models`)

```bash
curl http://127.0.0.1:8787/openai/qwen/v1/models \
  -H "Authorization: Bearer $QWEN_KEY"
```

## 6. Gateway Health & Provider Metadata

```bash
curl http://127.0.0.1:8787/health
curl http://127.0.0.1:8787/api/providers
```

## 7. JavaScript (OpenAI SDK / Fetch)

```javascript
const response = await fetch('http://127.0.0.1:8787/openai/gemini/v1/chat/completions', {
	method: 'POST',
	headers: {
		Authorization: 'Bearer YOUR_GEMINI_KEY',
		'Content-Type': 'application/json',
	},
	body: JSON.stringify({
		model: 'gemini-2.5-flash',
		messages: [{ role: 'user', content: 'Hello from JavaScript!' }],
	}),
});

const data = await response.json();
console.log(data.choices[0].message.content);
```

## 8. Python (`openai` SDK)

```python
from openai import OpenAI

client = OpenAI(
    api_key="YOUR_CLAUDE_KEY",
    base_url="http://127.0.0.1:8787/openai/claude/v1",
)

resp = client.chat.completions.create(
    model="claude-sonnet-4-20250514",
    messages=[{"role": "user", "content": "Hello from Python!"}],
)
print(resp.choices[0].message.content)
```
