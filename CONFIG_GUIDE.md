# Configuration Guide - AI Gateway v2.0

This guide explains how to configure and extend the AI Gateway service.

## Provider Configuration (`src/config.js`)

All providers are defined in `PROVIDERS` inside `src/config.js`:

```javascript
export const PROVIDERS = {
	providerkey: {
		name: 'Display Name',
		region: 'international', // 'international' | 'china'
		baseURL: 'https://api.provider.com',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai', // 'openai' | 'gemini' | 'claude'
		defaultModel: 'model-name',
		docsURL: 'https://docs.provider.com',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			embeddings: '/v1/embeddings',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},
};
```

`DEFAULT_MODELS` is derived automatically from each provider's `defaultModel` field.

## Adding a New OpenAI-Compatible Provider

For any provider that speaks the OpenAI API format, **only `src/config.js` needs to be edited**—`src/providers/index.js` and `src/formats/index.js` route dynamically by `nativeFormat`:

1. Add the provider entry to `PROVIDERS` in `src/config.js` with `nativeFormat: 'openai'`.
2. Even if the provider uses non-`/v1` paths (like `/v4/chat/completions` or `/chat/completions`), list them under `endpoints`. Canonical `/openai/<provider>/v1/chat/completions`, `/v1/embeddings`, and `/v1/models` requests are rewritten automatically by `src/providers/openai.js`.
3. Cross-format calls (`/claude/<provider>/...` and `/gemini/<provider>/...`) and SSE streaming work automatically.

## Adding a Custom Non-OpenAI Format

If you need to support a completely new protocol format:

1. Create `src/formats/<newformat>.js` implementing `convertRequest(request, targetFormat)` and `convertResponse(response, sourceFormat, model)`.
2. Register the format in `src/formats/index.js` and `FORMATS` in `src/config.js`.
3. Add stream conversion rules in `src/formats/stream.js`.
4. Add a provider adapter in `src/providers/<newformat>.js` and register it in `formatAdapters` inside `src/providers/index.js`.

## Verification

Run the test suite after modifying `src/config.js`:

```bash
npm run test:run
```
