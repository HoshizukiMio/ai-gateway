import { describe, it, expect } from 'vitest';
import { convertRequest, convertResponse } from '../src/formats/index.js';

describe('Format Converters', () => {
	it('converts OpenAI -> Gemini (system, multimodal, tools, tool_calls, tool result)', () => {
		const req = {
			model: 'gemini-2.5-flash',
			temperature: 0.3,
			max_tokens: 512,
			response_format: { type: 'json_object' },
			tools: [
				{
					type: 'function',
					function: {
						name: 'get_weather',
						description: 'Get weather',
						parameters: {
							$schema: 'http://json-schema.org/draft-07/schema#',
							type: 'object',
							properties: { city: { type: 'string' } },
						},
					},
				},
			],
			messages: [
				{ role: 'system', content: 'Be concise.' },
				{
					role: 'user',
					content: [
						{ type: 'text', text: 'Check this:' },
						{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
					],
				},
				{
					role: 'assistant',
					content: null,
					tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"Tokyo"}' } }],
				},
				{ role: 'tool', tool_call_id: 'call_1', content: '{"temp":22}' },
			],
		};

		const converted = convertRequest(req, 'openai', 'gemini');
		expect(converted.systemInstruction.parts[0].text).toBe('Be concise.');
		expect(converted.contents[0].parts[1].inlineData).toEqual({ mimeType: 'image/png', data: 'AAAA' });
		expect(converted.contents[1].parts[0].functionCall).toEqual({ name: 'get_weather', args: { city: 'Tokyo' } });
		expect(converted.contents[2].parts[0].functionResponse).toEqual({ name: 'get_weather', response: { temp: 22 } });
		expect(converted.generationConfig.responseMimeType).toBe('application/json');
		expect(converted.tools[0].functionDeclarations[0].parameters.$schema).toBeUndefined();
	});

	it('converts OpenAI -> Claude (merges consecutive user roles and maps tools)', () => {
		const req = {
			model: 'claude-sonnet-4-20250514',
			messages: [
				{ role: 'system', content: 'Sys prompt' },
				{ role: 'user', content: 'First' },
				{ role: 'user', content: 'Second' },
			],
			tools: [
				{
					type: 'function',
					function: {
						name: 'search',
						description: 'Search web',
						parameters: { type: 'object', properties: { q: { type: 'string' } } },
					},
				},
			],
			tool_choice: 'required',
		};

		const converted = convertRequest(req, 'openai', 'claude');
		expect(converted.system).toBe('Sys prompt');
		expect(converted.max_tokens).toBe(4096);
		expect(converted.messages).toHaveLength(1);
		expect(converted.messages[0].role).toBe('user');
		expect(converted.messages[0].content).toHaveLength(2);
		expect(converted.tool_choice).toEqual({ type: 'any' });
	});

	it('converts Claude -> OpenAI-compatible providers like deepseek and qwen', () => {
		const claudeReq = {
			system: 'You are helpful.',
			messages: [{ role: 'user', content: 'Hello DeepSeek' }],
			max_tokens: 200,
			stream: true,
		};

		const reqForDeepSeek = convertRequest(claudeReq, 'claude', 'deepseek');
		expect(reqForDeepSeek.messages).toEqual([
			{ role: 'system', content: 'You are helpful.' },
			{ role: 'user', content: 'Hello DeepSeek' },
		]);
		expect(reqForDeepSeek.max_tokens).toBe(200);
		expect(reqForDeepSeek.stream).toBe(true);

		const openAiResp = {
			id: 'resp-1',
			model: 'deepseek-chat',
			choices: [{ message: { role: 'assistant', content: 'Hi there!' }, finish_reason: 'stop' }],
			usage: { prompt_tokens: 10, completion_tokens: 5 },
		};
		const claudeResp = convertResponse(openAiResp, 'deepseek', 'claude', 'deepseek-chat');
		expect(claudeResp.type).toBe('message');
		expect(claudeResp.content).toEqual([{ type: 'text', text: 'Hi there!' }]);
		expect(claudeResp.stop_reason).toBe('end_turn');
		expect(claudeResp.usage).toEqual({ input_tokens: 10, output_tokens: 5 });
	});

	it('converts Gemini <-> Claude and Gemini -> OpenAI responses with function calls', () => {
		const geminiReq = {
			systemInstruction: { parts: [{ text: 'Speak JSON' }] },
			contents: [{ role: 'user', parts: [{ text: 'Ping' }] }],
			generationConfig: { maxOutputTokens: 300, temperature: 0.2 },
		};

		const toClaudeReq = convertRequest(geminiReq, 'gemini', 'claude');
		expect(toClaudeReq.system).toBe('Speak JSON');
		expect(toClaudeReq.max_tokens).toBe(300);

		const toOpenAiReq = convertRequest(geminiReq, 'gemini', 'qwen');
		expect(toOpenAiReq.messages).toEqual([
			{ role: 'system', content: 'Speak JSON' },
			{ role: 'user', content: 'Ping' },
		]);

		const geminiResp = {
			candidates: [
				{
					content: {
						parts: [
							{ text: 'Thinking...', thought: true },
							{ text: 'Answer' },
							{ functionCall: { name: 'calc', args: { x: 1 } } },
						],
					},
					finishReason: 'STOP',
				},
			],
			usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 4, totalTokenCount: 12 },
		};

		const asOpenAI = convertResponse(geminiResp, 'gemini', 'openai', 'gemini-2.5-flash');
		expect(asOpenAI.choices[0].message.content).toBe('Answer');
		expect(asOpenAI.choices[0].message.tool_calls[0].function).toEqual({ name: 'calc', arguments: '{"x":1}' });
		expect(asOpenAI.choices[0].finish_reason).toBe('tool_calls');

		const asClaude = convertResponse(geminiResp, 'gemini', 'claude', 'gemini-2.5-flash');
		expect(asClaude.stop_reason).toBe('tool_use');
		expect(asClaude.content).toHaveLength(2);
	});

	it('throws descriptive error on invalid input structures', () => {
		expect(() => convertRequest({}, 'openai', 'claude')).toThrow(/messages/);
		expect(() => convertRequest({}, 'claude', 'gemini')).toThrow(/messages/);
		expect(() => convertRequest({}, 'gemini', 'openai')).toThrow(/contents/);
	});

	it('handles tool_choice none, omits stream_options, merges Gemini turns, sanitizes schemas, and preserves parallel tool IDs', () => {
		const oaiToClaude = convertRequest(
			{
				messages: [{ role: 'user', content: 'hi' }],
				tool_choice: 'none',
			},
			'openai',
			'claude'
		);
		expect(oaiToClaude.tool_choice).toEqual({ type: 'none' });

		const claudeToOai = convertRequest(
			{
				messages: [{ role: 'user', content: 'hi' }],
				stream: true,
			},
			'claude',
			'mistral'
		);
		expect(claudeToOai.stream).toBe(true);
		expect(claudeToOai.stream_options).toBeUndefined();

		const claudeToGem = convertRequest(
			{
				messages: [
					{ role: 'user', content: 'part1' },
					{ role: 'user', content: 'part2' },
				],
				tools: [
					{
						name: 'lookup',
						input_schema: {
							$schema: 'http://json-schema.org/draft-07/schema#',
							type: 'object',
							additionalProperties: false,
							properties: {
								additionalProperties: { type: 'string' },
							},
						},
					},
				],
			},
			'claude',
			'gemini'
		);
		expect(claudeToGem.contents).toHaveLength(1);
		expect(claudeToGem.contents[0].parts).toEqual([{ text: 'part1' }, { text: 'part2' }]);
		const declSchema = claudeToGem.tools[0].functionDeclarations[0].parameters;
		expect(declSchema.$schema).toBeUndefined();
		expect(declSchema.additionalProperties).toBeUndefined();
		expect(declSchema.properties.additionalProperties).toEqual({ type: 'string' });

		const gemParallelTools = convertRequest(
			{
				contents: [
					{
						role: 'model',
						parts: [
							{ functionCall: { name: 'weather', args: { city: 'A' } } },
							{ functionCall: { name: 'weather', args: { city: 'B' } } },
						],
					},
					{
						role: 'user',
						parts: [
							{ functionResponse: { name: 'weather', response: { temp: 10 } } },
							{ functionResponse: { name: 'weather', response: { temp: 20 } } },
						],
					},
				],
			},
			'gemini',
			'openai'
		);
		const callIds = gemParallelTools.messages[0].tool_calls.map((tc) => tc.id);
		expect(callIds[0]).not.toBe(callIds[1]);
		expect(gemParallelTools.messages[1].tool_call_id).toBe(callIds[0]);
		expect(gemParallelTools.messages[2].tool_call_id).toBe(callIds[1]);
	});
});
