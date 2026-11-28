import { describe, it, expect } from 'vitest';
import { parseRoute, validateRequest, routeRequest } from '../src/router.js';
import { extractApiKey, extractModelFromEndpoint } from '../src/utils.js';
import { getAllProviders } from '../src/config.js';

describe('Router & Utils', () => {
	it('parses valid route URLs and normalizes case', () => {
		const route = parseRoute(new URL('https://gw.test/OpenAI/DeepSeek/v1/chat/completions?foo=bar&key=secret'));
		expect(route.valid).toBe(true);
		expect(route.format).toBe('openai');
		expect(route.provider).toBe('deepseek');
		expect(route.endpoint).toBe('/v1/chat/completions');
		expect(route.query).toEqual({ foo: 'bar' });
	});

	it('rejects path traversal and short paths', () => {
		const traversal = parseRoute(new URL('https://gw.test/openai/openai/..%2fsecrets'));
		expect(traversal.valid).toBe(false);
		expect(traversal.status).toBe(400);

		const tooShort = parseRoute(new URL('https://gw.test/openai/openai'));
		expect(tooShort.valid).toBe(false);
		expect(tooShort.status).toBe(400);
	});

	it('dynamically lists all providers on unsupported provider error', () => {
		const route = parseRoute(new URL('https://gw.test/openai/unknown/v1/chat/completions'));
		expect(route.valid).toBe(false);
		expect(route.status).toBe(400);
		for (const p of getAllProviders()) {
			expect(route.error).toContain(p);
		}
	});

	it('extracts API keys from all supported sources', () => {
		expect(extractApiKey(new Request('https://gw.test', { headers: { Authorization: 'bearer sk-123 ' } }))).toBe('sk-123');
		expect(extractApiKey(new Request('https://gw.test', { headers: { 'x-api-key': 'ant-key' } }))).toBe('ant-key');
		expect(extractApiKey(new Request('https://gw.test', { headers: { 'x-goog-api-key': 'goog-key' } }))).toBe('goog-key');
		expect(extractApiKey(new Request('https://gw.test?key=q-key'))).toBe('q-key');
		expect(extractApiKey(new Request('https://gw.test'))).toBeNull();
	});

	it('returns 401 when API key is missing and 405 on unsupported method', () => {
		const missingKey = validateRequest(new Request('https://gw.test/openai/openai/v1/chat/completions', { method: 'POST' }));
		expect(missingKey.valid).toBe(false);
		expect(missingKey.status).toBe(401);

		const badMethod = validateRequest(
			new Request('https://gw.test/openai/openai/v1/chat/completions', {
				method: 'DELETE',
				headers: { Authorization: 'Bearer sk-1' },
			})
		);
		expect(badMethod.valid).toBe(false);
		expect(badMethod.status).toBe(405);
	});

	it('preserves anthropic headers in routeRequest', () => {
		const req = new Request('https://gw.test/claude/claude/v1/messages', {
			method: 'POST',
			headers: {
				'x-api-key': 'k',
				'anthropic-version': '2024-01-01',
				'anthropic-beta': 'tools-2024-04-04',
			},
		});
		const result = routeRequest(req);
		expect(result.valid).toBe(true);
		expect(result.extraHeaders).toEqual({
			'anthropic-version': '2024-01-01',
			'anthropic-beta': 'tools-2024-04-04',
		});
	});

	it('extracts model from Gemini endpoints while ignoring placeholder', () => {
		expect(extractModelFromEndpoint('/v1beta/models/gemini-2.5-flash:generateContent')).toBe('gemini-2.5-flash');
		expect(extractModelFromEndpoint('/v1beta/models/{model}:generateContent')).toBeNull();
	});
});
