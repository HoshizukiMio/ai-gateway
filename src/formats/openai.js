/**
 * OpenAI Format Converter
 * Handles conversion from OpenAI format to Claude/Gemini requests,
 * and from Claude/Gemini responses back to OpenAI format.
 */

import { deepClone, generateId, safeJsonParse } from '../utils.js';
import {
	parseDataUrl,
	sanitizeGeminiSchema,
	normalizeContentToText,
	mergeConsecutiveClaudeMessages,
	mergeConsecutiveGeminiContents,
	claudeStopToOpenAI,
	geminiFinishToOpenAI,
} from './helpers.js';

/**
 * Convert OpenAI content (string or array of parts) into Gemini parts.
 * @param {string|Array} content
 * @returns {Array<Object>}
 */
function openAIContentToGeminiParts(content) {
	if (typeof content === 'string') {
		return content ? [{ text: content }] : [{ text: '' }];
	}
	if (!Array.isArray(content)) {
		return [{ text: '' }];
	}

	const parts = [];
	for (const item of content) {
		if (!item) continue;
		if (item.type === 'text') {
			parts.push({ text: item.text ?? '' });
		} else if (item.type === 'image_url') {
			const url = typeof item.image_url === 'string' ? item.image_url : item.image_url?.url;
			if (!url) continue;
			const parsed = parseDataUrl(url);
			if (parsed) {
				parts.push({
					inlineData: {
						mimeType: parsed.mediaType,
						data: parsed.data,
					},
				});
			} else {
				parts.push({
					fileData: {
						mimeType: 'image/jpeg',
						fileUri: url,
					},
				});
			}
		}
	}

	return parts.length > 0 ? parts : [{ text: '' }];
}

/**
 * Convert OpenAI content (string or array of parts) into Claude content blocks.
 * @param {string|Array} content
 * @returns {string|Array<Object>}
 */
function openAIContentToClaudeBlocks(content) {
	if (typeof content === 'string') {
		return content;
	}
	if (!Array.isArray(content)) {
		return '';
	}

	const blocks = [];
	for (const item of content) {
		if (!item) continue;
		if (item.type === 'text') {
			blocks.push({ type: 'text', text: item.text ?? '' });
		} else if (item.type === 'image_url') {
			const url = typeof item.image_url === 'string' ? item.image_url : item.image_url?.url;
			if (!url) continue;
			const parsed = parseDataUrl(url);
			if (parsed) {
				blocks.push({
					type: 'image',
					source: {
						type: 'base64',
						media_type: parsed.mediaType,
						data: parsed.data,
					},
				});
			} else {
				blocks.push({
					type: 'image',
					source: {
						type: 'url',
						url,
					},
				});
			}
		}
	}

	return blocks.length > 0 ? blocks : '';
}

/**
 * Convert OpenAI request to Gemini generateContent format.
 * @param {Object} openaiRequest
 * @returns {Object}
 */
export function toGemini(openaiRequest) {
	if (!Array.isArray(openaiRequest?.messages)) {
		throw new Error('Invalid OpenAI request: "messages" must be an array');
	}

	const {
		messages,
		temperature,
		top_p,
		top_k,
		max_tokens,
		max_completion_tokens,
		stop,
		tools,
		tool_choice,
		response_format,
	} = openaiRequest;

	const systemParts = [];
	const contents = [];
	const toolCallNames = new Map();

	for (const msg of messages) {
		if (!msg) continue;

		if (msg.role === 'system' || msg.role === 'developer') {
			const text = normalizeContentToText(msg.content);
			if (text) systemParts.push({ text });
			continue;
		}

		if (msg.role === 'tool') {
			const fnName = msg.name || toolCallNames.get(msg.tool_call_id) || 'function';
			const resultObj =
				typeof msg.content === 'string' ? safeJsonParse(msg.content, { result: msg.content }) : msg.content;
			const responsePayload =
				resultObj !== null && typeof resultObj === 'object' && !Array.isArray(resultObj)
					? resultObj
					: { result: resultObj };

			const part = {
				functionResponse: {
					name: fnName,
					response: responsePayload,
				},
			};

			const prev = contents[contents.length - 1];
			if (prev && prev.role === 'user' && prev.parts.some((p) => p.functionResponse)) {
				prev.parts.push(part);
			} else {
				contents.push({ role: 'user', parts: [part] });
			}
			continue;
		}

		const role = msg.role === 'assistant' ? 'model' : 'user';
		const parts = [];

		if (msg.content !== null && msg.content !== undefined && msg.content !== '') {
			parts.push(...openAIContentToGeminiParts(msg.content));
		}

		if (Array.isArray(msg.tool_calls)) {
			for (const tc of msg.tool_calls) {
				if (tc?.id && tc?.function?.name) {
					toolCallNames.set(tc.id, tc.function.name);
				}
				if (tc?.function?.name) {
					parts.push({
						functionCall: {
							name: tc.function.name,
							args: safeJsonParse(tc.function.arguments, {}),
						},
					});
				}
			}
		}

		if (parts.length === 0) {
			parts.push({ text: '' });
		}

		contents.push({ role, parts });
	}

	const geminiRequest = { contents: mergeConsecutiveGeminiContents(contents) };

	if (systemParts.length > 0) {
		geminiRequest.systemInstruction = { parts: systemParts };
	}

	const generationConfig = {};
	if (temperature !== undefined) generationConfig.temperature = temperature;
	if (top_p !== undefined) generationConfig.topP = top_p;
	if (top_k !== undefined) generationConfig.topK = top_k;
	const resolvedMaxTokens = max_completion_tokens ?? max_tokens;
	if (resolvedMaxTokens !== undefined) generationConfig.maxOutputTokens = resolvedMaxTokens;
	if (stop !== undefined) {
		generationConfig.stopSequences = Array.isArray(stop) ? stop : [stop];
	}
	if (response_format?.type === 'json_object') {
		generationConfig.responseMimeType = 'application/json';
	} else if (response_format?.type === 'json_schema' && response_format.json_schema?.schema) {
		generationConfig.responseMimeType = 'application/json';
		generationConfig.responseSchema = sanitizeGeminiSchema(response_format.json_schema.schema);
	}

	if (Object.keys(generationConfig).length > 0) {
		geminiRequest.generationConfig = generationConfig;
	}

	if (Array.isArray(tools) && tools.length > 0) {
		const functionDeclarations = tools
			.filter((t) => t?.type === 'function' && t.function?.name)
			.map((t) => ({
				name: t.function.name,
				description: t.function.description || '',
				parameters: t.function.parameters ? sanitizeGeminiSchema(t.function.parameters) : undefined,
			}));
		if (functionDeclarations.length > 0) {
			geminiRequest.tools = [{ functionDeclarations }];
		}
	}

	if (tool_choice !== undefined) {
		if (tool_choice === 'none') {
			geminiRequest.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
		} else if (tool_choice === 'required') {
			geminiRequest.toolConfig = { functionCallingConfig: { mode: 'ANY' } };
		} else if (tool_choice === 'auto') {
			geminiRequest.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
		} else if (typeof tool_choice === 'object' && tool_choice?.function?.name) {
			geminiRequest.toolConfig = {
				functionCallingConfig: {
					mode: 'ANY',
					allowedFunctionNames: [tool_choice.function.name],
				},
			};
		}
	}

	return geminiRequest;
}

/**
 * Convert OpenAI request to Claude Messages API format.
 * @param {Object} openaiRequest
 * @returns {Object}
 */
export function toClaude(openaiRequest) {
	if (!Array.isArray(openaiRequest?.messages)) {
		throw new Error('Invalid OpenAI request: "messages" must be an array');
	}

	const {
		messages,
		model,
		temperature,
		top_p,
		max_tokens,
		max_completion_tokens,
		stop,
		stream,
		tools,
		tool_choice,
	} = openaiRequest;

	const systemTexts = [];
	const claudeMessages = [];

	for (const msg of messages) {
		if (!msg) continue;

		if (msg.role === 'system' || msg.role === 'developer') {
			const text = normalizeContentToText(msg.content);
			if (text) systemTexts.push(text);
			continue;
		}

		if (msg.role === 'tool') {
			const contentValue =
				typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? '');
			claudeMessages.push({
				role: 'user',
				content: [
					{
						type: 'tool_result',
						tool_use_id: msg.tool_call_id || generateId('toolu'),
						content: contentValue,
					},
				],
			});
			continue;
		}

		if (msg.role === 'assistant' && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
			const blocks = [];
			if (msg.content) {
				const text = normalizeContentToText(msg.content);
				if (text) blocks.push({ type: 'text', text });
			}
			for (const tc of msg.tool_calls) {
				if (!tc?.function?.name) continue;
				blocks.push({
					type: 'tool_use',
					id: tc.id || generateId('toolu'),
					name: tc.function.name,
					input: safeJsonParse(tc.function.arguments, {}),
				});
			}
			claudeMessages.push({ role: 'assistant', content: blocks });
			continue;
		}

		claudeMessages.push({
			role: msg.role === 'assistant' ? 'assistant' : 'user',
			content: openAIContentToClaudeBlocks(msg.content),
		});
	}

	const claudeRequest = {
		model: model || 'claude-sonnet-4-20250514',
		messages: mergeConsecutiveClaudeMessages(claudeMessages),
		max_tokens: max_completion_tokens ?? max_tokens ?? 4096,
	};

	if (systemTexts.length > 0) {
		claudeRequest.system = systemTexts.join('\n\n');
	}
	if (temperature !== undefined) claudeRequest.temperature = temperature;
	if (top_p !== undefined) claudeRequest.top_p = top_p;
	if (stop !== undefined) {
		claudeRequest.stop_sequences = Array.isArray(stop) ? stop : [stop];
	}
	if (stream !== undefined) claudeRequest.stream = stream;

	if (Array.isArray(tools) && tools.length > 0) {
		const mappedTools = tools
			.filter((t) => t?.type === 'function' && t.function?.name)
			.map((t) => ({
				name: t.function.name,
				description: t.function.description || '',
				input_schema: t.function.parameters || { type: 'object', properties: {} },
			}));
		if (mappedTools.length > 0) {
			claudeRequest.tools = mappedTools;
		}
	}

	if (tool_choice !== undefined) {
		if (tool_choice === 'none') {
			claudeRequest.tool_choice = { type: 'none' };
		} else if (tool_choice === 'auto') {
			claudeRequest.tool_choice = { type: 'auto' };
		} else if (tool_choice === 'required') {
			claudeRequest.tool_choice = { type: 'any' };
		} else if (typeof tool_choice === 'object' && tool_choice?.function?.name) {
			claudeRequest.tool_choice = { type: 'tool', name: tool_choice.function.name };
		}
	}

	return claudeRequest;
}

/**
 * Convert Gemini response to OpenAI chat completion format.
 * @param {Object} geminiResponse
 * @param {string} model
 * @returns {Object}
 */
export function fromGemini(geminiResponse, model = 'gemini-2.5-flash') {
	const candidate = geminiResponse.candidates?.[0];

	if (!candidate) {
		return {
			id: generateId('chatcmpl'),
			object: 'chat.completion',
			created: Math.floor(Date.now() / 1000),
			model,
			choices: [],
			usage: {
				prompt_tokens: geminiResponse.usageMetadata?.promptTokenCount || 0,
				completion_tokens: geminiResponse.usageMetadata?.candidatesTokenCount || 0,
				total_tokens: geminiResponse.usageMetadata?.totalTokenCount || 0,
			},
		};
	}

	const parts = candidate.content?.parts || [];
	const textParts = [];
	const toolCalls = [];

	for (const part of parts) {
		if (part.thought) continue;
		if (typeof part.text === 'string') {
			textParts.push(part.text);
		} else if (part.functionCall) {
			toolCalls.push({
				id: generateId('call'),
				type: 'function',
				function: {
					name: part.functionCall.name,
					arguments: JSON.stringify(part.functionCall.args || {}),
				},
			});
		}
	}

	const message = {
		role: 'assistant',
		content: textParts.length > 0 ? textParts.join('') : toolCalls.length > 0 ? null : '',
	};

	if (toolCalls.length > 0) {
		message.tool_calls = toolCalls;
	}

	return {
		id: generateId('chatcmpl'),
		object: 'chat.completion',
		created: Math.floor(Date.now() / 1000),
		model,
		choices: [
			{
				index: 0,
				message,
				finish_reason: geminiFinishToOpenAI(candidate.finishReason, toolCalls.length > 0),
			},
		],
		usage: {
			prompt_tokens: geminiResponse.usageMetadata?.promptTokenCount || 0,
			completion_tokens: geminiResponse.usageMetadata?.candidatesTokenCount || 0,
			total_tokens: geminiResponse.usageMetadata?.totalTokenCount || 0,
		},
	};
}

/**
 * Convert Claude Messages response to OpenAI chat completion format.
 * @param {Object} claudeResponse
 * @param {string} model
 * @returns {Object}
 */
export function fromClaude(claudeResponse, model = 'claude-sonnet-4-20250514') {
	const blocks = Array.isArray(claudeResponse.content) ? claudeResponse.content : [];
	const textParts = [];
	const toolCalls = [];

	for (const block of blocks) {
		if (!block) continue;
		if (block.type === 'text') {
			textParts.push(block.text || '');
		} else if (block.type === 'tool_use') {
			toolCalls.push({
				id: block.id || generateId('call'),
				type: 'function',
				function: {
					name: block.name,
					arguments: JSON.stringify(block.input || {}),
				},
			});
		}
	}

	const message = {
		role: 'assistant',
		content: textParts.length > 0 ? textParts.join('') : toolCalls.length > 0 ? null : '',
	};

	if (toolCalls.length > 0) {
		message.tool_calls = toolCalls;
	}

	const inputTokens = claudeResponse.usage?.input_tokens || 0;
	const outputTokens = claudeResponse.usage?.output_tokens || 0;

	return {
		id: claudeResponse.id || generateId('chatcmpl'),
		object: 'chat.completion',
		created: Math.floor(Date.now() / 1000),
		model: claudeResponse.model || model,
		choices: [
			{
				index: 0,
				message,
				finish_reason: claudeStopToOpenAI(claudeResponse.stop_reason),
			},
		],
		usage: {
			prompt_tokens: inputTokens,
			completion_tokens: outputTokens,
			total_tokens: inputTokens + outputTokens,
		},
	};
}

/**
 * Convert an OpenAI-formatted request to the target native format.
 * @param {Object} request
 * @param {string} targetFormat
 * @returns {Object}
 */
export function convertRequest(request, targetFormat) {
	switch (targetFormat) {
		case 'gemini':
			return toGemini(request);
		case 'claude':
			return toClaude(request);
		case 'openai':
		default:
			return deepClone(request);
	}
}

/**
 * Convert a provider response from sourceFormat to OpenAI format.
 * @param {Object} response
 * @param {string} sourceFormat
 * @param {string} model
 * @returns {Object}
 */
export function convertResponse(response, sourceFormat, model) {
	switch (sourceFormat) {
		case 'gemini':
			return fromGemini(response, model);
		case 'claude':
			return fromClaude(response, model);
		case 'openai':
		default:
			return response;
	}
}
