# AI Gateway Provider Testing Script (v2.0)
# Tests all 16 supported providers

Write-Host "==================================" -ForegroundColor Cyan
Write-Host "AI Gateway Provider Testing" -ForegroundColor Cyan
Write-Host "Testing All 16 Providers" -ForegroundColor Cyan
Write-Host "==================================" -ForegroundColor Cyan
Write-Host ""

$GATEWAY_URL = "http://127.0.0.1:8787"

$providers = [ordered]@{
    "OpenAI"      = @{ key = $env:OPENAI_KEY;      url = "$GATEWAY_URL/openai/openai/v1/chat/completions";      model = "gpt-4o-mini" }
    "Gemini"      = @{ key = $env:GEMINI_KEY;      url = "$GATEWAY_URL/openai/gemini/v1/chat/completions";      model = "gemini-2.5-flash" }
    "Claude"      = @{ key = $env:CLAUDE_KEY;      url = "$GATEWAY_URL/openai/claude/v1/chat/completions";      model = "claude-sonnet-4-20250514" }
    "Mistral"     = @{ key = $env:MISTRAL_KEY;     url = "$GATEWAY_URL/openai/mistral/v1/chat/completions";     model = "mistral-small-latest" }
    "Cohere"      = @{ key = $env:COHERE_KEY;      url = "$GATEWAY_URL/openai/cohere/v1/chat/completions";      model = "command-a-03-2025" }
    "DeepSeek"    = @{ key = $env:DEEPSEEK_KEY;    url = "$GATEWAY_URL/openai/deepseek/v1/chat/completions";    model = "deepseek-chat" }
    "Qwen"        = @{ key = $env:QWEN_KEY;        url = "$GATEWAY_URL/openai/qwen/v1/chat/completions";        model = "qwen-plus" }
    "GLM"         = @{ key = $env:GLM_KEY;         url = "$GATEWAY_URL/openai/glm/v1/chat/completions";         model = "glm-4-flash" }
    "ERNIE"       = @{ key = $env:ERNIE_KEY;       url = "$GATEWAY_URL/openai/ernie/v1/chat/completions";       model = "ernie-4.5-turbo-128k" }
    "Groq"        = @{ key = $env:GROQ_KEY;        url = "$GATEWAY_URL/openai/groq/v1/chat/completions";        model = "llama-3.3-70b-versatile" }
    "Perplexity"  = @{ key = $env:PERPLEXITY_KEY;  url = "$GATEWAY_URL/openai/perplexity/v1/chat/completions";  model = "sonar" }
    "OpenRouter"  = @{ key = $env:OPENROUTER_KEY;  url = "$GATEWAY_URL/openai/openrouter/v1/chat/completions";  model = "openai/gpt-4o-mini" }
    "xAI"         = @{ key = $env:XAI_KEY;         url = "$GATEWAY_URL/openai/xai/v1/chat/completions";         model = "grok-3-mini" }
    "Moonshot"    = @{ key = $env:MOONSHOT_KEY;    url = "$GATEWAY_URL/openai/moonshot/v1/chat/completions";    model = "moonshot-v1-8k" }
    "SiliconFlow" = @{ key = $env:SILICONFLOW_KEY; url = "$GATEWAY_URL/openai/siliconflow/v1/chat/completions"; model = "Qwen/Qwen2.5-7B-Instruct" }
    "Volcengine"  = @{ key = $env:VOLCENGINE_KEY;  url = "$GATEWAY_URL/openai/volcengine/v1/chat/completions";  model = "doubao-1-5-pro-32k-250115" }
}

$successCount = 0
$skipCount = 0
$failCount = 0

foreach ($providerName in $providers.Keys) {
    $config = $providers[$providerName]
    Write-Host "Testing: $providerName" -ForegroundColor Yellow

    if (-not $config.key) {
        Write-Host "  ⊘ Skipped (no API key set)" -ForegroundColor Gray
        $skipCount++
        Write-Host ""
        continue
    }

    $headers = @{
        "Authorization" = "Bearer $($config.key)"
        "Content-Type"  = "application/json"
    }

    $body = @{
        model = $config.model
        messages = @(@{ role = "user"; content = "Say 'Hello from $providerName!'" })
    } | ConvertTo-Json

    try {
        $response = Invoke-RestMethod -Uri $config.url -Method POST -Headers $headers -Body $body -TimeoutSec 30 -ErrorAction Stop
        if ($response.choices -and $response.choices.Count -gt 0) {
            Write-Host "  ✓ Success" -ForegroundColor Green
            Write-Host "  Response: $($response.choices[0].message.content)" -ForegroundColor Gray
            $successCount++
        } else {
            Write-Host "  ✗ Failed: Unexpected response format" -ForegroundColor Red
            $failCount++
        }
    } catch {
        Write-Host "  ✗ Failed: $($_.Exception.Message)" -ForegroundColor Red
        $failCount++
    }

    Write-Host ""
    Start-Sleep -Milliseconds 300
}

Write-Host "==================================" -ForegroundColor Cyan
Write-Host "Summary: Success=$successCount  Skipped=$skipCount  Failed=$failCount" -ForegroundColor Cyan
Write-Host "==================================" -ForegroundColor Cyan
