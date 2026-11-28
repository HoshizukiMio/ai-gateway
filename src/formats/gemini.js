/**
 * Google Gemini Format Converter
 * Handles conversion from Gemini format to OpenAI/Claude requests,
 * and from OpenAI/Claude responses back to Gemini format.
 */

import { deepClone, generateId, safeJsonParse } from '../utils.js';
import {
	openAIFinishToGemini,
	claudeStopToGemini,
	mergeConsecutiveClaudeMessages,
	normalizeContentToText,
} from './helpers.js';

/**
 * Convert Gemini parts array into OpenAI content (string or multimodal array) plus tool calls/results.
 * @param {Array<Object>} parts
 * @returns {{ contentParts: Array, functionCalls: Array, functionResponses: Array }}
 */
function inspectGeminiParts(parts = []) {
	const contentParts = [];
	const functionCalls = [];
	const functionResponses = [];

	for (const part of parts) {
		if (!part) continue;
		if (typeof part.text === 'string') {
			contentParts.push({ type: 'text', text: part.text });
		} else if (part.inlineData) {
			contentParts.push({
				type: 'image_url',
				image_url: {
					url: `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`,
				},
			});
		} else if (part.fileData?.fileUri) {
			contentParts.push({
				type: 'image_url',
				image_url: { url: part.fileData.fileUri },
			});
		} else if (part.functionCall) {
			functionCalls.push(part.functionCall);
		} else if (part.functionResponse) {
			functionResponses.push(part.functionResponse);
		}
	}

	return { contentParts, functionCalls, functionResponses };
}

/**
 * Convert Gemini generateContent request to OpenAI Chat Completions format.
 * @param {Object} geminiRequest
 * @returns {Object}
 */
export function toOpenAI(geminiRequest) {
	if (!Array.isArray(geminiRequest?.contents)) {
		throw new Error('Invalid Gemini request: "contents" must be an array');
	}

	const { contents, systemInstruction, generationConfig, tools, toolConfig } = geminiRequest;
	const messages = [];

	if (systemInstruction?.parts) {
		const sysText = systemInstruction.parts.map((p) => p.text || '').join('\n');
		if (sysText) {
			messages.push({ role: 'system', content: sysText });
		}
	}

	const pendingToolIds = new Map();

	const pushToolId = (name, id) => {
		if (!pendingToolIds.has(name)) pendingToolIds.set(name, []);
		pendingToolIds.get(name).push(id);
	};

	const shiftToolId = (name) => {
		const queue = pendingToolIds.get(name);
		if (queue && queue.length > 0) return queue.shift();
		return generateId('call');
	};

	for (const item of contents) {
		if (!item) continue;
		const role = item.role === 'model' ? 'assistant' : 'user';
		const { contentParts, functionCalls, functionResponses } = inspectGeminiParts(item.parts || []);

		if (functionResponses.length > 0) {
			for (const fr of functionResponses) {
				const callId = shiftToolId(fr.name);
				messages.push({
					role: 'tool',
					tool_call_id: callId,
					name: fr.name,
					content: JSON.stringify(fr.response ?? {}),
				});
			}
			if (contentParts.length === 0 && functionCalls.length === 0) {
				continue;
			}
		}

		const openAIContent =
			contentParts.length === 0
				? functionCalls.length > 0
					? null
					: ''
				: contentParts.every((p) => p.type === 'text')
					? contentParts.map((p) => p.text).join('')
					: contentParts;

		const message = { role, content: openAIContent };

		if (functionCalls.length > 0) {
			message.tool_calls = functionCalls.map((fc) => {
				const id = generateId('call');
				pushToolId(fc.name, id);
				return {
					id,
					type: 'function',
					function: {
						name: fc.name,
						arguments: JSON.stringify(fc.args || {}),
					},
				};
			});
		}

		messages.push(message);
	}

	const openaiRequest = { messages };

	if (generationConfig?.temperature !== undefined) {
		openaiRequest.temperature = generationConfig.temperature;
	}
	if (generationConfig?.topP !== undefined) {
		openaiRequest.top_p = generationConfig.topP;
	}
	if (generationConfig?.maxOutputTokens !== undefined) {
		openaiRequest.max_tokens = generationConfig.maxOutputTokens;
	}
	if (generationConfig?.stopSequences !== undefined) {
		openaiRequest.stop = generationConfig.stopSequences;
	}
	if (generationConfig?.responseMimeType === 'application/json') {
		openaiRequest.response_format = { type: 'json_object' };
	}

	if (Array.isArray(tools) && tools.length > 0) {
		const mapped = [];
		for (const toolGroup of tools) {
			for (const decl of toolGroup?.functionDeclarations || []) {
				mapped.push({
					type: 'function',
					function: {
						name: decl.name,
						description: decl.description || '',
						parameters: decl.parameters || { type: 'object', properties: {} },
					},
				});
			}
		}
		if (mapped.length > 0) {
			openaiRequest.tools = mapped;
		}
	}

	const mode = toolConfig?.functionCallingConfig?.mode;
	if (mode === 'NONE') openaiRequest.tool_choice = 'none';
	else if (mode === 'AUTO') openaiRequest.tool_choice = 'auto';
	else if (mode === 'ANY') {
		const allowed = toolConfig?.functionCallingConfig?.allowedFunctionNames;
		if (Array.isArray(allowed) && allowed.length === 1) {
			openaiRequest.tool_choice = { type: 'function', function: { name: allowed[0] } };
		} else {
			openaiRequest.tool_choice = 'required';
		}
	}

	return openaiRequest;
}

/**
 * Convert Gemini generateContent request to Claude Messages format.
 * @param {Object} geminiRequest
 * @returns {Object}
 */
export function toClaude(geminiRequest) {
	if (!Array.isArray(geminiRequest?.contents)) {
		throw new Error('Invalid Gemini request: "contents" must be an array');
	}

	const { contents, systemInstruction, generationConfig, tools, toolConfig } = geminiRequest;
	const pendingToolIds = new Map();
	const rawMessages = [];

	const pushToolId = (name, id) => {
		if (!pendingToolIds.has(name)) pendingToolIds.set(name, []);
		pendingToolIds.get(name).push(id);
	};

	const shiftToolId = (name) => {
		const queue = pendingToolIds.get(name);
		if (queue && queue.length > 0) return queue.shift();
		return generateId('toolu');
	};

	for (const item of contents) {
		if (!item || item.role === 'system') continue;
		const role = item.role === 'model' ? 'assistant' : 'user';
		const blocks = [];

		for (const part of item.parts || []) {
			if (!part) continue;
			if (typeof part.text === 'string') {
				blocks.push({ type: 'text', text: part.text });
			} else if (part.inlineData) {
				blocks.push({
					type: 'image',
					source: {
						type: 'base64',
						media_type: part.inlineData.mimeType || 'image/png',
						data: part.inlineData.data,
					},
				});
			} else if (part.fileData?.fileUri) {
				blocks.push({
					type: 'image',
					source: { type: 'url', url: part.fileData.fileUri },
				});
			} else if (part.functionCall) {
				const id = generateId('toolu');
				pushToolId(part.functionCall.name, id);
				blocks.push({
					type: 'tool_use',
					id,
					name: part.functionCall.name,
					input: part.functionCall.args || {},
				});
			} else if (part.functionResponse) {
				const id = shiftToolId(part.functionResponse.name);
				blocks.push({
					type: 'tool_result',
					tool_use_id: id,
					content: JSON.stringify(part.functionResponse.response ?? {}),
				});
			}
		}

		rawMessages.push({
			role,
			content: blocks.length > 0 ? blocks : [{ type: 'text', text: '' }],
		});
	}

	const claudeRequest = {
		messages: mergeConsecutiveClaudeMessages(rawMessages),
		max_tokens: generationConfig?.maxOutputTokens || 4096,
	};

	if (systemInstruction?.parts) {
		const sysText = systemInstruction.parts.map((p) => p.text || '').join('\n');
		if (sysText) claudeRequest.system = sysText;
	}

	if (generationConfig?.temperature !== undefined) {
		claudeRequest.temperature = generationConfig.temperature;
	}
	if (generationConfig?.topP !== undefined) {
		claudeRequest.top_p = generationConfig.topP;
	}
	if (generationConfig?.stopSequences !== undefined) {
		claudeRequest.stop_sequences = generationConfig.stopSequences;
	}

	if (Array.isArray(tools) && tools.length > 0) {
		const mappedTools = [];
		for (const group of tools) {
			for (const decl of group?.functionDeclarations || []) {
				mappedTools.push({
					name: decl.name,
					description: decl.description || '',
					input_schema: decl.parameters || { type: 'object', properties: {} },
				});
			}
		}
		if (mappedTools.length > 0) {
			claudeRequest.tools = mappedTools;
		}
	}

	const mode = toolConfig?.functionCallingConfig?.mode;
	if (mode === 'AUTO') claudeRequest.tool_choice = { type: 'auto' };
	else if (mode === 'ANY') {
		const allowed = toolConfig?.functionCallingConfig?.allowedFunctionNames;
		if (Array.isArray(allowed) && allowed.length === 1) {
			claudeRequest.tool_choice = { type: 'tool', name: allowed[0] };
		} else {
			claudeRequest.tool_choice = { type: 'any' };
		}
	}

	return claudeRequest;
}

/**
 * Convert OpenAI response to Gemini generateContent format.
 * @param {Object} openaiResponse
 * @returns {Object}
 */
export function fromOpenAI(openaiResponse) {
	const choice = openaiResponse.choices?.[0];

	if (!choice) {
		return {
			candidates: [],
			usageMetadata: {
				promptTokenCount: openaiResponse.usage?.prompt_tokens || 0,
				candidatesTokenCount: openaiResponse.usage?.completion_tokens || 0,
				totalTokenCount: openaiResponse.usage?.total_tokens || 0,
			},
		};
	}

	const parts = [];
	const text = normalizeContentToText(choice.message?.content);
	if (text) {
		parts.push({ text });
	}
	if (Array.isArray(choice.message?.tool_calls)) {
		for (const tc of choice.message.tool_calls) {
			if (!tc?.function?.name) continue;
			parts.push({
				functionCall: {
					name: tc.function.name,
					args: safeJsonParse(tc.function.arguments, {}),
				},
			});
		}
	}
	if (parts.length === 0) {
		parts.push({ text: '' });
	}

	return {
		candidates: [
			{
				content: {
					parts,
					role: 'model',
				},
				finishReason: openAIFinishToGemini(choice.finish_reason),
				index: 0,
			},
		],
		usageMetadata: {
			promptTokenCount: openaiResponse.usage?.prompt_tokens || 0,
			candidatesTokenCount: openaiResponse.usage?.completion_tokens || 0,
			totalTokenCount: openaiResponse.usage?.total_tokens || 0,
		},
	};
}

/**
 * Convert Claude Messages response to Gemini generateContent format.
 * @param {Object} claudeResponse
 * @returns {Object}
 */
export function fromClaude(claudeResponse) {
	const blocks = Array.isArray(claudeResponse.content) ? claudeResponse.content : [];
	const parts = [];

	for (const block of blocks) {
		if (!block) continue;
		if (block.type === 'text') {
			parts.push({ text: block.text || '' });
		} else if (block.type === 'tool_use') {
			parts.push({
				functionCall: {
					name: block.name,
					args: block.input || {},
				},
			});
		}
	}
	if (parts.length === 0) {
		parts.push({ text: '' });
	}

	const inputTokens = claudeResponse.usage?.input_tokens || 0;
	const outputTokens = claudeResponse.usage?.output_tokens || 0;

	return {
		candidates: [
			{
				content: {
					parts,
					role: 'model',
				},
				finishReason: claudeStopToGemini(claudeResponse.stop_reason),
				index: 0,
			},
		],
		usageMetadata: {
			promptTokenCount: inputTokens,
			candidatesTokenCount: outputTokens,
			totalTokenCount: inputTokens + outputTokens,
		},
	};
}

/**
 * Convert a Gemini-formatted request to the target native format.
 * @param {Object} request
 * @param {string} targetFormat
 * @returns {Object}
 */
export function convertRequest(request, targetFormat) {
	switch (targetFormat) {
		case 'openai':
			return toOpenAI(request);
		case 'claude':
			return toClaude(request);
		case 'gemini':
		default:
			return deepClone(request);
	}
}

/**
 * Convert a provider response from sourceFormat to Gemini format.
 * @param {Object} response
 * @param {string} sourceFormat
 * @returns {Object}
 */
export function convertResponse(response, sourceFormat) {
	switch (sourceFormat) {
		case 'openai':
			return fromOpenAI(response);
		case 'claude':
			return fromClaude(response);
		case 'gemini':
		default:
			return response;
	}
}
