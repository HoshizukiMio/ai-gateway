/**
 * Claude (Anthropic) Format Converter
 * Handles conversion from Claude format to OpenAI/Gemini requests,
 * and from OpenAI/Gemini responses back to Claude format.
 */

import { deepClone, generateId, safeJsonParse } from '../utils.js';
import {
	openAIFinishToClaude,
	geminiFinishToClaude,
	normalizeContentToText,
	sanitizeGeminiSchema,
	mergeConsecutiveGeminiContents,
} from './helpers.js';

/**
 * Extract system prompt text from Claude's string or block-array `system` field.
 * @param {string|Array} system
 * @returns {string}
 */
function extractClaudeSystemText(system) {
	if (!system) return '';
	if (typeof system === 'string') return system;
	if (Array.isArray(system)) {
		return system
			.filter((b) => b && b.type === 'text')
			.map((b) => b.text || '')
			.join('\n\n');
	}
	return '';
}

/**
 * Convert Claude content blocks to OpenAI content parts.
 * @param {string|Array} content
 * @returns {string|Array<Object>}
 */
function claudeBlocksToOpenAIContent(content) {
	if (typeof content === 'string') return content;
	if (!Array.isArray(content)) return '';

	const parts = [];
	for (const block of content) {
		if (!block) continue;
		if (block.type === 'text') {
			parts.push({ type: 'text', text: block.text ?? '' });
		} else if (block.type === 'image' && block.source) {
			if (block.source.type === 'base64') {
				parts.push({
					type: 'image_url',
					image_url: {
						url: `data:${block.source.media_type};base64,${block.source.data}`,
					},
				});
			} else if (block.source.type === 'url') {
				parts.push({
					type: 'image_url',
					image_url: { url: block.source.url },
				});
			}
		}
	}

	if (parts.length === 1 && parts[0].type === 'text') {
		return parts[0].text;
	}
	return parts.length > 0 ? parts : '';
}

/**
 * Convert Claude Messages request to OpenAI Chat Completions format.
 * @param {Object} claudeRequest
 * @returns {Object}
 */
export function toOpenAI(claudeRequest) {
	if (!Array.isArray(claudeRequest?.messages)) {
		throw new Error('Invalid Claude request: "messages" must be an array');
	}

	const {
		messages,
		system,
		model,
		temperature,
		top_p,
		max_tokens,
		stop_sequences,
		stream,
		tools,
		tool_choice,
	} = claudeRequest;

	const openaiMessages = [];
	const systemText = extractClaudeSystemText(system);
	if (systemText) {
		openaiMessages.push({ role: 'system', content: systemText });
	}

	for (const msg of messages) {
		if (!msg) continue;

		if (Array.isArray(msg.content)) {
			const toolResults = msg.content.filter((b) => b?.type === 'tool_result');
			const toolUses = msg.content.filter((b) => b?.type === 'tool_use');
			const regularBlocks = msg.content.filter((b) => b?.type !== 'tool_result' && b?.type !== 'tool_use');

			if (toolResults.length > 0) {
				for (const tr of toolResults) {
					openaiMessages.push({
						role: 'tool',
						tool_call_id: tr.tool_use_id,
						content:
							typeof tr.content === 'string'
								? tr.content
								: normalizeContentToText(tr.content) || JSON.stringify(tr.content ?? ''),
					});
				}
				if (regularBlocks.length > 0) {
					openaiMessages.push({
						role: msg.role,
						content: claudeBlocksToOpenAIContent(regularBlocks),
					});
				}
				continue;
			}

			if (msg.role === 'assistant' && toolUses.length > 0) {
				const textContent = regularBlocks.length > 0 ? claudeBlocksToOpenAIContent(regularBlocks) : null;
				openaiMessages.push({
					role: 'assistant',
					content: textContent,
					tool_calls: toolUses.map((tu) => ({
						id: tu.id || generateId('call'),
						type: 'function',
						function: {
							name: tu.name,
							arguments: JSON.stringify(tu.input || {}),
						},
					})),
				});
				continue;
			}
		}

		openaiMessages.push({
			role: msg.role,
			content: claudeBlocksToOpenAIContent(msg.content),
		});
	}

	const openaiRequest = { messages: openaiMessages };
	if (model) openaiRequest.model = model;
	if (temperature !== undefined) openaiRequest.temperature = temperature;
	if (top_p !== undefined) openaiRequest.top_p = top_p;
	if (max_tokens !== undefined) openaiRequest.max_tokens = max_tokens;
	if (stop_sequences !== undefined) openaiRequest.stop = stop_sequences;
	if (stream !== undefined) {
		openaiRequest.stream = stream;
	}

	if (Array.isArray(tools) && tools.length > 0) {
		openaiRequest.tools = tools.map((t) => ({
			type: 'function',
			function: {
				name: t.name,
				description: t.description || '',
				parameters: t.input_schema || { type: 'object', properties: {} },
			},
		}));
	}

	if (tool_choice) {
		if (tool_choice.type === 'auto') openaiRequest.tool_choice = 'auto';
		else if (tool_choice.type === 'any') openaiRequest.tool_choice = 'required';
		else if (tool_choice.type === 'tool' && tool_choice.name) {
			openaiRequest.tool_choice = { type: 'function', function: { name: tool_choice.name } };
		}
	}

	return openaiRequest;
}

/**
 * Convert Claude Messages request to Gemini generateContent format.
 * @param {Object} claudeRequest
 * @returns {Object}
 */
export function toGemini(claudeRequest) {
	if (!Array.isArray(claudeRequest?.messages)) {
		throw new Error('Invalid Claude request: "messages" must be an array');
	}

	const { messages, system, temperature, top_p, top_k, max_tokens, stop_sequences, tools, tool_choice } =
		claudeRequest;

	const toolUseIdToName = new Map();
	const contents = [];

	for (const msg of messages) {
		if (!msg) continue;
		const role = msg.role === 'assistant' ? 'model' : 'user';

		if (typeof msg.content === 'string') {
			contents.push({ role, parts: [{ text: msg.content }] });
			continue;
		}

		if (Array.isArray(msg.content)) {
			const parts = [];
			for (const block of msg.content) {
				if (!block) continue;
				if (block.type === 'text') {
					parts.push({ text: block.text ?? '' });
				} else if (block.type === 'image' && block.source) {
					if (block.source.type === 'base64') {
						parts.push({
							inlineData: {
								mimeType: block.source.media_type,
								data: block.source.data,
							},
						});
					} else if (block.source.type === 'url') {
						parts.push({
							fileData: {
								mimeType: 'image/jpeg',
								fileUri: block.source.url,
							},
						});
					}
				} else if (block.type === 'tool_use') {
					if (block.id && block.name) toolUseIdToName.set(block.id, block.name);
					parts.push({
						functionCall: {
							name: block.name,
							args: block.input || {},
						},
					});
				} else if (block.type === 'tool_result') {
					const fnName = toolUseIdToName.get(block.tool_use_id) || 'function';
					const rawContent =
						typeof block.content === 'string'
							? safeJsonParse(block.content, { result: block.content })
							: { result: normalizeContentToText(block.content) };
					const responsePayload =
						rawContent !== null && typeof rawContent === 'object' && !Array.isArray(rawContent)
							? rawContent
							: { result: rawContent };
					parts.push({
						functionResponse: {
							name: fnName,
							response: responsePayload,
						},
					});
				}
			}
			contents.push({ role, parts: parts.length > 0 ? parts : [{ text: '' }] });
		} else {
			contents.push({ role, parts: [{ text: '' }] });
		}
	}

	const geminiRequest = { contents: mergeConsecutiveGeminiContents(contents) };

	const systemText = extractClaudeSystemText(system);
	if (systemText) {
		geminiRequest.systemInstruction = { parts: [{ text: systemText }] };
	}

	const generationConfig = {};
	if (temperature !== undefined) generationConfig.temperature = temperature;
	if (top_p !== undefined) generationConfig.topP = top_p;
	if (top_k !== undefined) generationConfig.topK = top_k;
	if (max_tokens !== undefined) generationConfig.maxOutputTokens = max_tokens;
	if (stop_sequences !== undefined) generationConfig.stopSequences = stop_sequences;
	if (Object.keys(generationConfig).length > 0) {
		geminiRequest.generationConfig = generationConfig;
	}

	if (Array.isArray(tools) && tools.length > 0) {
		geminiRequest.tools = [
			{
				functionDeclarations: tools.map((t) => ({
					name: t.name,
					description: t.description || '',
					parameters: t.input_schema ? sanitizeGeminiSchema(t.input_schema) : undefined,
				})),
			},
		];
	}

	if (tool_choice) {
		if (tool_choice.type === 'auto') {
			geminiRequest.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
		} else if (tool_choice.type === 'any') {
			geminiRequest.toolConfig = { functionCallingConfig: { mode: 'ANY' } };
		} else if (tool_choice.type === 'tool' && tool_choice.name) {
			geminiRequest.toolConfig = {
				functionCallingConfig: {
					mode: 'ANY',
					allowedFunctionNames: [tool_choice.name],
				},
			};
		}
	}

	return geminiRequest;
}

/**
 * Convert OpenAI response to Claude Messages format.
 * @param {Object} openaiResponse
 * @param {string} model
 * @returns {Object}
 */
export function fromOpenAI(openaiResponse, model = 'claude-sonnet-4-20250514') {
	const choice = openaiResponse.choices?.[0];

	if (!choice) {
		return {
			id: generateId('msg'),
			type: 'message',
			role: 'assistant',
			content: [],
			model: openaiResponse.model || model,
			stop_reason: null,
			stop_sequence: null,
			usage: {
				input_tokens: openaiResponse.usage?.prompt_tokens || 0,
				output_tokens: openaiResponse.usage?.completion_tokens || 0,
			},
		};
	}

	const contentBlocks = [];
	if (choice.message?.content) {
		contentBlocks.push({ type: 'text', text: choice.message.content });
	}
	if (Array.isArray(choice.message?.tool_calls)) {
		for (const tc of choice.message.tool_calls) {
			if (!tc?.function?.name) continue;
			contentBlocks.push({
				type: 'tool_use',
				id: tc.id || generateId('toolu'),
				name: tc.function.name,
				input: safeJsonParse(tc.function.arguments, {}),
			});
		}
	}

	return {
		id: openaiResponse.id || generateId('msg'),
		type: 'message',
		role: 'assistant',
		content: contentBlocks,
		model: openaiResponse.model || model,
		stop_reason: openAIFinishToClaude(choice.finish_reason),
		stop_sequence: null,
		usage: {
			input_tokens: openaiResponse.usage?.prompt_tokens || 0,
			output_tokens: openaiResponse.usage?.completion_tokens || 0,
		},
	};
}

/**
 * Convert Gemini response to Claude Messages format.
 * @param {Object} geminiResponse
 * @param {string} model
 * @returns {Object}
 */
export function fromGemini(geminiResponse, model = 'claude-sonnet-4-20250514') {
	const candidate = geminiResponse.candidates?.[0];

	if (!candidate) {
		return {
			id: generateId('msg'),
			type: 'message',
			role: 'assistant',
			content: [],
			model,
			stop_reason: null,
			stop_sequence: null,
			usage: {
				input_tokens: geminiResponse.usageMetadata?.promptTokenCount || 0,
				output_tokens: geminiResponse.usageMetadata?.candidatesTokenCount || 0,
			},
		};
	}

	const parts = candidate.content?.parts || [];
	const contentBlocks = [];
	let hasToolUse = false;

	for (const part of parts) {
		if (part.thought) continue;
		if (typeof part.text === 'string') {
			contentBlocks.push({ type: 'text', text: part.text });
		} else if (part.functionCall) {
			hasToolUse = true;
			contentBlocks.push({
				type: 'tool_use',
				id: generateId('toolu'),
				name: part.functionCall.name,
				input: part.functionCall.args || {},
			});
		}
	}

	return {
		id: generateId('msg'),
		type: 'message',
		role: 'assistant',
		content: contentBlocks,
		model,
		stop_reason: geminiFinishToClaude(candidate.finishReason, hasToolUse),
		stop_sequence: null,
		usage: {
			input_tokens: geminiResponse.usageMetadata?.promptTokenCount || 0,
			output_tokens: geminiResponse.usageMetadata?.candidatesTokenCount || 0,
		},
	};
}

/**
 * Convert a Claude-formatted request to the target native format.
 * @param {Object} request
 * @param {string} targetFormat
 * @returns {Object}
 */
export function convertRequest(request, targetFormat) {
	switch (targetFormat) {
		case 'openai':
			return toOpenAI(request);
		case 'gemini':
			return toGemini(request);
		case 'claude':
		default:
			return deepClone(request);
	}
}

/**
 * Convert a provider response from sourceFormat to Claude format.
 * @param {Object} response
 * @param {string} sourceFormat
 * @param {string} model
 * @returns {Object}
 */
export function convertResponse(response, sourceFormat, model) {
	switch (sourceFormat) {
		case 'openai':
			return fromOpenAI(response, model);
		case 'gemini':
			return fromGemini(response, model);
		case 'claude':
		default:
			return response;
	}
}
