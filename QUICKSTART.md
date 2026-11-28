# 快速开始指南

## 5 分钟上手 AI Gateway v2.0

### 1. 安装依赖并运行测试

```bash
npm install
npm run test:run
```

### 2. 启动本地开发服务器

```bash
npm run dev
```

服务将在 `http://127.0.0.1:8787` 启动：
- 浏览器访问 `http://127.0.0.1:8787/` 可打开 Web 控制台与内置 **Live Playground**
- 访问 `/health` 查看运行状态
- 访问 `/api/providers` 获取 16 个提供商的端点元数据

### 3. 测试跨格式调用（含流式 SSE）

#### OpenAI 格式 → Gemini

```powershell
$headers = @{
    "Authorization" = "Bearer YOUR_GEMINI_KEY"
    "Content-Type" = "application/json"
}

$body = @{
    model = "gemini-2.5-flash"
    messages = @(
        @{ role = "user"; content = "解释什么是人工智能" }
    )
} | ConvertTo-Json

$response = Invoke-RestMethod -Uri "http://127.0.0.1:8787/openai/gemini/v1/chat/completions" `
    -Method POST -Headers $headers -Body $body

Write-Host $response.choices[0].message.content
```

#### OpenAI 格式 → Claude

```powershell
$headers = @{
    "Authorization" = "Bearer YOUR_CLAUDE_KEY"
    "Content-Type" = "application/json"
}

$body = @{
    model = "claude-sonnet-4-20250514"
    messages = @(
        @{ role = "system"; content = "你是一个简洁的助手" },
        @{ role = "user"; content = "你好" }
    )
} | ConvertTo-Json

$response = Invoke-RestMethod -Uri "http://127.0.0.1:8787/openai/claude/v1/chat/completions" `
    -Method POST -Headers $headers -Body $body

Write-Host $response.choices[0].message.content
```

### 4. 部署到生产环境

```bash
npx wrangler login
npm run deploy
```

部署成功后即可在 `https://ai-gateway.<your-subdomain>.workers.dev` 使用全部 16 个提供商和跨格式转换功能。
