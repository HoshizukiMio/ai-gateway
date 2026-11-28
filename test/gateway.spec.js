import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../src/index.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
	vi.restoreAllMocks();
});

describe('AI Gateway Worker Integration', () => {
	it('serves UI on /, health on /health, and metadata on /api/providers', async () => {
		const uiResp = await worker.fetch(new Request('https://gw.test/'));
		expect(uiResp.status).toBe(200);
		expect(uiResp.headers.get('Content-Type')).toContain('text/html');
		const html = await uiResp.text();
		expect(html).toContain('OpenRouter');
		expect(html).toContain('SiliconFlow');
		expect(html).toContain('在线调试');
		expect(html).toContain('fallbackCopyText');
		expect(html).toContain('/\\r?\\n\\r?\\n/');

		const healthResp = await worker.fetch(new Request('https://gw.test/health'));
		expect(healthResp.status).toBe(200);
		const health = await healthResp.json();
		expect(health.status).toBe('ok');
		expect(health.providers).toBe(16);

		const metaResp = await worker.fetch(new Request('https://gw.test/api/providers'));
		const meta = await metaResp.json();
		expect(Object.keys(meta.providers)).toHaveLength(16);
	});

	it('handles CORS preflight and 401/405 errors', async () => {
		const opts = await worker.fetch(new Request('https://gw.test/openai/openai/v1/chat/completions', { method: 'OPTIONS' }));
		expect(opts.status).toBe(204);
		expect(opts.headers.get('Access-Control-Allow-Origin')).toBe('*');

		const unauth = await worker.fetch(
			new Request('https://gw.test/openai/openai/v1/chat/completions', { method: 'POST', body: '{}' })
		);
		expect(unauth.status).toBe(401);
	});

	it('maps /openai/claude/v1/chat/completions to /v1/messages and converts response', async () => {
		const fetchMock = vi.fn(async (url, init) => {
			expect(url).toBe('https://api.anthropic.com/v1/messages');
			expect(init.headers['x-api-key']).toBe('claude-key');
			expect(init.headers['anthropic-version']).toBe('2023-06-01');
			const upstreamBody = JSON.parse(init.body);
			expect(upstreamBody.system).toBe('Be brief');
			expect(upstreamBody.messages).toEqual([{ role: 'user', content: 'Hi' }]);

			return new Response(
				JSON.stringify({
					id: 'msg_1',
					type: 'message',
					role: 'assistant',
					content: [{ type: 'text', text: 'Hello from Claude' }],
					model: 'claude-sonnet-4-20250514',
					stop_reason: 'end_turn',
					usage: { input_tokens: 5, output_tokens: 4 },
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			);
		});
		globalThis.fetch = fetchMock;

		const resp = await worker.fetch(
			new Request('https://gw.test/openai/claude/v1/chat/completions', {
				method: 'POST',
				headers: { Authorization: 'Bearer claude-key', 'Content-Type': 'application/json' },
				body: JSON.stringify({
					model: 'claude-sonnet-4-20250514',
					messages: [
						{ role: 'system', content: 'Be brief' },
						{ role: 'user', content: 'Hi' },
					],
				}),
			})
		);

		expect(resp.status).toBe(200);
		const data = await resp.json();
		expect(data.choices[0].message.content).toBe('Hello from Claude');
		expect(data.choices[0].finish_reason).toBe('stop');
	});

	it('streams /openai/gemini/v1/chat/completions using :streamGenerateContent?alt=sse and x-goog-api-key', async () => {
		const encoder = new TextEncoder();
		globalThis.fetch = vi.fn(async (url, init) => {
			expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse');
			expect(init.headers['x-goog-api-key']).toBe('gem-key');
			expect(url).not.toContain('gem-key');

			const sse = new ReadableStream({
				start(c) {
					c.enqueue(
						encoder.encode(
							'data: {"candidates":[{"content":{"parts":[{"text":"Streamed Gemini"}]},"finishReason":"STOP"}]}\n\n'
						)
					);
					c.close();
				},
			});
			return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
		});

		const resp = await worker.fetch(
			new Request('https://gw.test/openai/gemini/v1/chat/completions', {
				method: 'POST',
				headers: { Authorization: 'Bearer gem-key', 'Content-Type': 'application/json' },
				body: JSON.stringify({
					model: 'gemini-2.5-flash',
					stream: true,
					messages: [{ role: 'user', content: 'Hello' }],
				}),
			})
		);

		expect(resp.status).toBe(200);
		expect(resp.headers.get('Content-Type')).toContain('text/event-stream');
		const text = await resp.text();
		expect(text).toContain('"content":"Streamed Gemini"');
		expect(text).toContain('data: [DONE]');
	});

	it('rewrites canonical /v1/chat/completions paths for glm, volcengine, qwen, and supports GET /v1/models', async () => {
		const seenUrls = [];
		globalThis.fetch = vi.fn(async (url, init) => {
			seenUrls.push({ url, method: init.method });
			return new Response(JSON.stringify({ data: [] }), { status: 200 });
		});

		await worker.fetch(
			new Request('https://gw.test/openai/glm/v1/chat/completions', {
				method: 'POST',
				headers: { Authorization: 'Bearer k' },
				body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
			})
		);
		await worker.fetch(
			new Request('https://gw.test/openai/volcengine/v1/chat/completions', {
				method: 'POST',
				headers: { Authorization: 'Bearer k' },
				body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
			})
		);
		await worker.fetch(
			new Request('https://gw.test/openai/qwen/v1/models', {
				method: 'GET',
				headers: { Authorization: 'Bearer k' },
			})
		);

		expect(seenUrls).toEqual([
			{ url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', method: 'POST' },
			{ url: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions', method: 'POST' },
			{ url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/models', method: 'GET' },
		]);
	});

	it('preserves upstream 429 error status even when stream=true', async () => {
		globalThis.fetch = vi.fn(async () => {
			return new Response(JSON.stringify({ error: { message: 'Rate limit exceeded' } }), { status: 429 });
		});

		const resp = await worker.fetch(
			new Request('https://gw.test/openai/deepseek/v1/chat/completions', {
				method: 'POST',
				headers: { Authorization: 'Bearer k' },
				body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'hi' }] }),
			})
		);

		expect(resp.status).toBe(429);
		const err = await resp.json();
		expect(err.error.message).toContain('Rate limit exceeded');
	});

	it('propagates stream=true when converting Gemini :streamGenerateContent to OpenAI-compatible providers', async () => {
		const encoder = new TextEncoder();
		globalThis.fetch = vi.fn(async (url, init) => {
			expect(url).toBe('https://api.deepseek.com/v1/chat/completions');
			const body = JSON.parse(init.body);
			expect(body.stream).toBe(true);
			expect(body.model).toBe('deepseek-chat');

			const sse = new ReadableStream({
				start(c) {
					c.enqueue(encoder.encode('data: {"choices":[{"index":0,"delta":{"content":"你好"}}]}\n\n'));
					c.enqueue(encoder.encode('data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n'));
					c.enqueue(encoder.encode('data: [DONE]\n\n'));
					c.close();
				},
			});
			return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
		});

		const resp = await worker.fetch(
			new Request('https://gw.test/gemini/deepseek/v1beta/models/deepseek-chat:streamGenerateContent', {
				method: 'POST',
				headers: { Authorization: 'Bearer ds-key', 'Content-Type': 'application/json' },
				body: JSON.stringify({
					contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
				}),
			})
		);

		expect(resp.status).toBe(200);
		const text = await resp.text();
		expect(text).toContain('"text":"你好"');
		expect(text).toContain('"finishReason":"STOP"');
	});

	it('handles /favicon.ico, enforces GET/HEAD on built-in routes, strips models/ prefix for Gemini, and forwards OpenRouter headers', async () => {
		const fav = await worker.fetch(new Request('https://gw.test/favicon.ico'));
		expect(fav.status).toBe(204);

		const badHealth = await worker.fetch(new Request('https://gw.test/health', { method: 'POST' }));
		expect(badHealth.status).toBe(405);

		const headHealth = await worker.fetch(new Request('https://gw.test/health', { method: 'HEAD' }));
		expect(headHealth.status).toBe(200);
		expect(await headHealth.text()).toBe('');

		globalThis.fetch = vi.fn(async (url, init) => {
			if (url.includes('generativelanguage.googleapis.com')) {
				expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
				return new Response(
					JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }] }),
					{ status: 200 }
				);
			}
			expect(init.headers['http-referer']).toBe('https://app.example');
			expect(init.headers['x-title']).toBe('DemoApp');
			return new Response(new Uint8Array([1, 2, 3]), {
				status: 200,
				headers: { 'Content-Type': 'application/octet-stream' },
			});
		});

		const gemResp = await worker.fetch(
			new Request('https://gw.test/openai/gemini/v1/chat/completions', {
				method: 'POST',
				headers: { Authorization: 'Bearer g-key' },
				body: JSON.stringify({ model: 'models/gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }] }),
			})
		);
		expect(gemResp.status).toBe(200);

		const binResp = await worker.fetch(
			new Request('https://gw.test/openai/openrouter/v1/files/f1/content', {
				method: 'GET',
				headers: {
					Authorization: 'Bearer or-key',
					'HTTP-Referer': 'https://app.example',
					'X-Title': 'DemoApp',
				},
			})
		);
		expect(binResp.status).toBe(200);
		expect(new Uint8Array(await binResp.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
	});
});
