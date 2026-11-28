import { describe, it, expect } from 'vitest';
import { createStreamTransformer } from '../src/formats/stream.js';

async function runStream(chunks, sourceFormat, targetFormat, model = 'test-model') {
	const encoder = new TextEncoder();
	const readable = new ReadableStream({
		start(controller) {
			for (const chunk of chunks) {
				controller.enqueue(encoder.encode(chunk));
			}
			controller.close();
		},
	});

	const transformed = readable.pipeThrough(createStreamTransformer(sourceFormat, targetFormat, model));
	return await new Response(transformed).text();
}

describe('Cross-Format SSE Streaming', () => {
	it('converts Claude SSE (including split UTF-8 frames and tool_use) -> OpenAI SSE', async () => {
		const rawChunks = [
			'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":12}}}\n\n',
			'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"你',
			'好"}}\n\nevent: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"get_time"}}\n\n',
			'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"tz\\":\\"UTC\\"}"}}\n\n',
			'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":9}}\n\n',
			'event: message_stop\ndata: {"type":"message_stop"}\n\n',
		];

		const output = await runStream(rawChunks, 'claude', 'openai', 'claude-sonnet-4-20250514');
		expect(output).toContain('"content":"你好"');
		expect(output).toContain('"name":"get_time"');
		expect(output).toContain('"finish_reason":"tool_calls"');
		expect(output).toContain('"total_tokens":21');
		expect(output).toContain('data: [DONE]');
	});

	it('converts Gemini SSE -> OpenAI SSE', async () => {
		const chunks = [
			'data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}\n\n',
			'data: {"candidates":[{"content":{"parts":[{"text":"world"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":2,"totalTokenCount":7}}\n\n',
		];

		const output = await runStream(chunks, 'gemini', 'openai', 'gemini-2.5-flash');
		expect(output).toContain('"content":"Hello "');
		expect(output).toContain('"content":"world"');
		expect(output).toContain('"finish_reason":"stop"');
		expect(output).toContain('data: [DONE]');
	});

	it('converts OpenAI SSE -> Claude SSE', async () => {
		const chunks = [
			'data: {"id":"1","choices":[{"index":0,"delta":{"role":"assistant","content":"Hi"}}]}\n\n',
			'data: {"id":"1","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
			'data: [DONE]\n\n',
		];

		const output = await runStream(chunks, 'openai', 'claude', 'gpt-4o-mini');
		expect(output).toContain('event: message_start');
		expect(output).toContain('"text":"Hi"');
		expect(output).toContain('"stop_reason":"end_turn"');
		expect(output).toContain('event: message_stop');
	});

	it('converts Gemini SSE -> Claude SSE', async () => {
		const chunks = [
			'data: {"candidates":[{"content":{"parts":[{"text":"Gem"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":3,"candidatesTokenCount":1}}\n\n',
		];

		const output = await runStream(chunks, 'gemini', 'claude', 'gemini-2.5-flash');
		expect(output).toContain('event: message_start');
		expect(output).toContain('"text":"Gem"');
		expect(output).toContain('"stop_reason":"end_turn"');
		expect(output).toContain('event: message_stop');
	});

	it('converts OpenAI SSE -> Gemini SSE', async () => {
		const chunks = [
			'data: {"choices":[{"index":0,"delta":{"content":"Stream"}}]}\n\n',
			'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":2}}\n\n',
		];

		const output = await runStream(chunks, 'openai', 'gemini', 'gpt-4o-mini');
		expect(output).toContain('"text":"Stream"');
		expect(output).toContain('"finishReason":"STOP"');
		expect(output).toContain('"totalTokenCount":6');
	});

	it('converts Claude SSE -> Gemini SSE', async () => {
		const chunks = [
			'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":6}}}\n\n',
			'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"ClaudeOut"}}\n\n',
			'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":3}}\n\n',
		];

		const output = await runStream(chunks, 'claude', 'gemini', 'claude-sonnet-4-20250514');
		expect(output).toContain('"text":"ClaudeOut"');
		expect(output).toContain('"finishReason":"STOP"');
		expect(output).toContain('"totalTokenCount":9');
	});

	it('preserves trailing OpenAI usage-only chunks (choices: []) in OpenAI -> Claude and OpenAI -> Gemini', async () => {
		const chunks = [
			'data: {"id":"1","choices":[{"index":0,"delta":{"role":"assistant","content":"Hi"}}]}\n\n',
			'data: {"id":"1","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
			'data: {"id":"1","choices":[],"usage":{"prompt_tokens":11,"completion_tokens":7,"total_tokens":18}}\n\n',
			'data: [DONE]\n\n',
		];

		const claudeOut = await runStream(chunks, 'openai', 'claude', 'gpt-4o-mini');
		expect(claudeOut).toContain('"output_tokens":7');
		expect(claudeOut).toContain('"stop_reason":"end_turn"');

		const geminiOut = await runStream(chunks, 'openai', 'gemini', 'gpt-4o-mini');
		expect(geminiOut).toContain('"finishReason":"STOP"');
		expect(geminiOut).toContain('"totalTokenCount":18');
	});
});
