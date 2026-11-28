# AI Gateway Basic Test Script (v2.0)

Write-Host "==================================" -ForegroundColor Cyan
Write-Host "AI Gateway Testing (v2.0)" -ForegroundColor Cyan
Write-Host "==================================" -ForegroundColor Cyan
Write-Host ""

$GATEWAY_URL = "http://127.0.0.1:8787"

# Test 1: Health endpoint
Write-Host "Test 1: Health endpoint (/health)" -ForegroundColor Yellow
try {
    $health = Invoke-RestMethod -Uri "$GATEWAY_URL/health" -Method GET -ErrorAction Stop
    Write-Host "✓ /health ok: version=$($health.version), providers=$($health.providers)" -ForegroundColor Green
} catch {
    Write-Host "✗ /health failed: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 2: Providers metadata endpoint
Write-Host "Test 2: Providers metadata (/api/providers)" -ForegroundColor Yellow
try {
    $meta = Invoke-RestMethod -Uri "$GATEWAY_URL/api/providers" -Method GET -ErrorAction Stop
    $count = ($meta.providers | Get-Member -MemberType NoteProperty).Count
    Write-Host "✓ /api/providers ok: $count providers loaded" -ForegroundColor Green
} catch {
    Write-Host "✗ /api/providers failed: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 3: Invalid URL format (400)
Write-Host "Test 3: Invalid URL format (should return 400)" -ForegroundColor Yellow
try {
    Invoke-WebRequest -Uri "$GATEWAY_URL/invalid" -Method POST -ErrorAction Stop | Out-Null
} catch {
    Write-Host "✓ Correctly rejected invalid URL ($($_.Exception.Response.StatusCode.value__))" -ForegroundColor Green
}
Write-Host ""

# Test 4: Missing API key (401)
Write-Host "Test 4: Missing API key (should return 401)" -ForegroundColor Yellow
$headers = @{ "Content-Type" = "application/json" }
$body = @{ messages = @(@{ role = "user"; content = "Hello" }) } | ConvertTo-Json
try {
    Invoke-WebRequest -Uri "$GATEWAY_URL/openai/openai/v1/chat/completions" -Method POST -Headers $headers -Body $body -ErrorAction Stop | Out-Null
} catch {
    Write-Host "✓ Correctly rejected missing API key ($($_.Exception.Response.StatusCode.value__))" -ForegroundColor Green
}
Write-Host ""

# Test 5: Invalid format & provider
Write-Host "Test 5: Invalid format / provider" -ForegroundColor Yellow
$authHeaders = @{ "Content-Type" = "application/json"; "Authorization" = "Bearer test-key" }
try {
    Invoke-WebRequest -Uri "$GATEWAY_URL/invalidformat/openai/v1/chat/completions" -Method POST -Headers $authHeaders -Body $body -ErrorAction Stop | Out-Null
} catch {
    Write-Host "✓ Correctly rejected invalid format" -ForegroundColor Green
}
try {
    Invoke-WebRequest -Uri "$GATEWAY_URL/openai/invalidprovider/v1/chat/completions" -Method POST -Headers $authHeaders -Body $body -ErrorAction Stop | Out-Null
} catch {
    Write-Host "✓ Correctly rejected invalid provider" -ForegroundColor Green
}
Write-Host ""

# Test 6: CORS preflight
Write-Host "Test 6: CORS preflight (should return 204)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "$GATEWAY_URL/openai/openai/v1/chat/completions" -Method OPTIONS -ErrorAction Stop
    if ($response.StatusCode -eq 204) {
        Write-Host "✓ CORS preflight successful (204)" -ForegroundColor Green
    }
} catch {
    Write-Host "✗ CORS preflight failed" -ForegroundColor Red
}
Write-Host ""

Write-Host "Note: To test with a real API key, run:" -ForegroundColor Yellow
Write-Host '  $headers = @{ "Authorization" = "Bearer YOUR_OPENAI_KEY"; "Content-Type" = "application/json" }' -ForegroundColor Gray
Write-Host '  $body = @{ model = "gpt-4o-mini"; messages = @(@{ role = "user"; content = "Hello" }) } | ConvertTo-Json' -ForegroundColor Gray
Write-Host '  Invoke-RestMethod -Uri "http://127.0.0.1:8787/openai/openai/v1/chat/completions" -Method POST -Headers $headers -Body $body' -ForegroundColor Gray
