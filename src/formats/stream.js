/**
 * Cross-Format Streaming SSE Converter
 *
 * Converts Server-Sent Events (SSE) streams in real time across:
 *   openai <-> claude <-> gemini
 */

import { generateId, safeJsonParse } from '../utils.js';
import {
	claudeStopToOpenAI,
	openAIFinishToClaude,
	geminiFinishToOpenAI,
	openAIFinishToGemini,
	geminiFinishToClaude,
	claudeStopToGemini,
} from './helpers.js';

function formatSseData(payload) {
	return `data: ${typeof payload === 'string' ? payload : JSON.stringify(payload)}\n\n`;
}

function formatSseEvent(eventName, payload) {
	return `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
}

/**
 * Build a stateful SSE frame processor for a given sourceFormat -> targetFormat pair.
 * @param {string} sourceFormat
 * @param {string} targetFormat
 * @param {string} model
 */
function createConverterState(sourceFormat, targetFormat, model) {
	const id = generateId(targetFormat === 'claude' ? 'msg' : 'chatcmpl');
	const created = Math.floor(Date.now() / 1000);

	// Shared state across chunks
	const state = {
		started: false,
		finished: false,
		textBlockStarted: false,
		textBlockClosed: false,
		nextBlockIndex: 0,
		textBlockIndex: 0,
		// Track tool call indices / pending JSON buffers
		toolCalls: new Map(), // index -> { id, name, argsBuffer, blockIndex, started }
		claudeBlocks: new Map(), // claude content_block index -> { type, id, name, inputJson, openAiIndex }
		inputTokens: 0,
		outputTokens: 0,
		finishReason: null,
		pendingGeminiFinish: null,
	};

	const openAIChunk = (delta, finishReason = null, usage = null) => {
		const chunk = {
			id,
			object: 'chat.completion.chunk',
			created,
			model,
			choices: [
				{
					index: 0,
					delta,
					finish_reason: finishReason,
				},
			],
		};
		if (usage) {
			chunk.usage = usage;
		}
		return formatSseData(chunk);
	};

	const ensureClaudeMessageStart = (emit) => {
		if (state.started) return;
		state.started = true;
		emit(
			formatSseEvent('message_start', {
				type: 'message_start',
				message: {
					id,
					type: 'message',
					role: 'assistant',
					content: [],
					model,
					stop_reason: null,
					stop_sequence: null,
					usage: { input_tokens: state.inputTokens, output_tokens: 0 },
				},
			})
		);
	};

	const closeClaudeTextBlockIfOpen = (emit) => {
		if (state.textBlockStarted && !state.textBlockClosed) {
			state.textBlockClosed = true;
			emit(
				formatSseEvent('content_block_stop', {
					type: 'content_block_stop',
					index: state.textBlockIndex,
				})
			);
		}
	};

	const emitClaudeFinish = (emit, stopReason = 'end_turn') => {
		if (state.finished) return;
		state.finished = true;
		ensureClaudeMessageStart(emit);
		closeClaudeTextBlockIfOpen(emit);

		for (const tc of state.toolCalls.values()) {
			if (tc.started && !tc.closed) {
				tc.closed = true;
				emit(formatSseEvent('content_block_stop', { type: 'content_block_stop', index: tc.blockIndex }));
			}
		}

		emit(
			formatSseEvent('message_delta', {
				type: 'message_delta',
				delta: { stop_reason: stopReason, stop_sequence: null },
				usage: { output_tokens: state.outputTokens },
			})
		);
		emit(formatSseEvent('message_stop', { type: 'message_stop' }));
	};

	return {
		handleEvent(eventName, rawData, emit) {
			if (rawData === '[DONE]') {
				if (!state.finished) {
					if (targetFormat === 'openai') {
						state.finished = true;
						emit(formatSseData('[DONE]'));
					} else if (targetFormat === 'claude') {
						emitClaudeFinish(emit, state.finishReason || 'end_turn');
					} else if (targetFormat === 'gemini') {
						if (state.pendingGeminiFinish) {
							const payload = {
								candidates: [
									{
										content: { role: 'model', parts: [] },
										finishReason: state.pendingGeminiFinish,
										index: 0,
									},
								],
							};
							if (state.inputTokens || state.outputTokens) {
								payload.usageMetadata = {
									promptTokenCount: state.inputTokens,
									candidatesTokenCount: state.outputTokens,
									totalTokenCount: state.inputTokens + state.outputTokens,
								};
							}
							state.pendingGeminiFinish = null;
							emit(formatSseData(payload));
						}
						state.finished = true;
					}
				}
				return;
			}

			let parsed;
			try {
				parsed = JSON.parse(rawData);
			} catch {
				return;
			}

			// 1. Claude -> OpenAI
			if (sourceFormat === 'claude' && targetFormat === 'openai') {
				const type = parsed.type || eventName;
				if (type === 'message_start') {
					state.inputTokens = parsed.message?.usage?.input_tokens || 0;
					if (!state.started) {
						state.started = true;
						emit(openAIChunk({ role: 'assistant', content: '' }));
					}
				} else if (type === 'content_block_start') {
					const block = parsed.content_block;
					if (block?.type === 'tool_use') {
						const openAiIndex = state.toolCalls.size;
						state.claudeBlocks.set(parsed.index, {
							type: 'tool_use',
							openAiIndex,
						});
						state.toolCalls.set(openAiIndex, { id: block.id, name: block.name });
						emit(
							openAIChunk({
								tool_calls: [
									{
										index: openAiIndex,
										id: block.id || generateId('call'),
										type: 'function',
										function: { name: block.name, arguments: '' },
									},
								],
							})
						);
					}
				} else if (type === 'content_block_delta') {
					const delta = parsed.delta;
					if (delta?.type === 'text_delta') {
						if (!state.started) {
							state.started = true;
							emit(openAIChunk({ role: 'assistant', content: delta.text || '' }));
						} else {
							emit(openAIChunk({ content: delta.text || '' }));
						}
					} else if (delta?.type === 'input_json_delta') {
						const info = state.claudeBlocks.get(parsed.index);
						if (info?.type === 'tool_use') {
							emit(
								openAIChunk({
									tool_calls: [
										{
											index: info.openAiIndex,
											function: { arguments: delta.partial_json || '' },
										},
									],
								})
							);
						}
					}
				} else if (type === 'message_delta') {
					state.outputTokens = parsed.usage?.output_tokens ?? state.outputTokens;
					const reason = claudeStopToOpenAI(parsed.delta?.stop_reason);
					emit(
						openAIChunk({}, reason, {
							prompt_tokens: state.inputTokens,
							completion_tokens: state.outputTokens,
							total_tokens: state.inputTokens + state.outputTokens,
						})
					);
				} else if (type === 'message_stop') {
					if (!state.finished) {
						state.finished = true;
						emit(formatSseData('[DONE]'));
					}
				}
				return;
			}

			// 2. Gemini -> OpenAI
			if (sourceFormat === 'gemini' && targetFormat === 'openai') {
				if (parsed.usageMetadata) {
					state.inputTokens = parsed.usageMetadata.promptTokenCount || state.inputTokens;
					state.outputTokens = parsed.usageMetadata.candidatesTokenCount || state.outputTokens;
				}
				const candidate = parsed.candidates?.[0];
				if (!candidate) return;

				const parts = candidate.content?.parts || [];
				let sawToolCall = false;

				for (const part of parts) {
					if (part.thought) continue;
					if (typeof part.text === 'string' && part.text.length > 0) {
						if (!state.started) {
							state.started = true;
							emit(openAIChunk({ role: 'assistant', content: part.text }));
						} else {
							emit(openAIChunk({ content: part.text }));
						}
					} else if (part.functionCall) {
						sawToolCall = true;
						const tcIndex = state.toolCalls.size;
						const callId = generateId('call');
						state.toolCalls.set(tcIndex, { id: callId });
						if (!state.started) {
							state.started = true;
							emit(openAIChunk({ role: 'assistant', content: null }));
						}
						emit(
							openAIChunk({
								tool_calls: [
									{
										index: tcIndex,
										id: callId,
										type: 'function',
										function: {
											name: part.functionCall.name,
											arguments: JSON.stringify(part.functionCall.args || {}),
										},
									},
								],
							})
						);
					}
				}

				if (candidate.finishReason) {
					const finishReason = geminiFinishToOpenAI(
						candidate.finishReason,
						sawToolCall || state.toolCalls.size > 0
					);
					const totalTokens = parsed.usageMetadata?.totalTokenCount || state.inputTokens + state.outputTokens;
					emit(
						openAIChunk({}, finishReason, {
							prompt_tokens: state.inputTokens,
							completion_tokens: state.outputTokens,
							total_tokens: totalTokens,
						})
					);
				}
				return;
			}

			// 3. OpenAI -> Claude
			if (sourceFormat === 'openai' && targetFormat === 'claude') {
				if (parsed.usage) {
					state.inputTokens = parsed.usage.prompt_tokens ?? state.inputTokens;
					state.outputTokens = parsed.usage.completion_tokens ?? state.outputTokens;
				}
				const choice = parsed.choices?.[0];
				if (!choice) {
					// Trailing usage-only chunk arrives with choices: [] right before [DONE]
					if (parsed.usage && state.finishReason && !state.finished) {
						emitClaudeFinish(emit, state.finishReason);
					}
					return;
				}

				ensureClaudeMessageStart(emit);

				const delta = choice.delta || {};
				if (typeof delta.content === 'string' && delta.content.length > 0) {
					if (!state.textBlockStarted) {
						state.textBlockStarted = true;
						state.textBlockIndex = state.nextBlockIndex++;
						emit(
							formatSseEvent('content_block_start', {
								type: 'content_block_start',
								index: state.textBlockIndex,
								content_block: { type: 'text', text: '' },
							})
						);
					}
					emit(
						formatSseEvent('content_block_delta', {
							type: 'content_block_delta',
							index: state.textBlockIndex,
							delta: { type: 'text_delta', text: delta.content },
						})
					);
				}

				if (Array.isArray(delta.tool_calls)) {
					closeClaudeTextBlockIfOpen(emit);
					for (const tcDelta of delta.tool_calls) {
						const tcIdx = tcDelta.index ?? 0;
						let entry = state.toolCalls.get(tcIdx);
						if (!entry) {
							const blockIndex = state.nextBlockIndex++;
							entry = {
								id: tcDelta.id || generateId('toolu'),
								name: tcDelta.function?.name || 'function',
								blockIndex,
								started: true,
								closed: false,
							};
							state.toolCalls.set(tcIdx, entry);
							emit(
								formatSseEvent('content_block_start', {
									type: 'content_block_start',
									index: blockIndex,
									content_block: {
										type: 'tool_use',
										id: entry.id,
										name: entry.name,
										input: {},
									},
								})
							);
						}
						if (tcDelta.function?.arguments) {
							emit(
								formatSseEvent('content_block_delta', {
									type: 'content_block_delta',
									index: entry.blockIndex,
									delta: {
										type: 'input_json_delta',
										partial_json: tcDelta.function.arguments,
									},
								})
							);
						}
					}
				}

				if (choice.finish_reason) {
					state.finishReason = openAIFinishToClaude(choice.finish_reason);
					// Defer emitClaudeFinish until trailing usage chunk / [DONE] / flush unless usage is already present
					if (parsed.usage && !state.finished) {
						emitClaudeFinish(emit, state.finishReason);
					}
				}
				return;
			}

			// 4. Gemini -> Claude
			if (sourceFormat === 'gemini' && targetFormat === 'claude') {
				if (parsed.usageMetadata) {
					state.inputTokens = parsed.usageMetadata.promptTokenCount || state.inputTokens;
					state.outputTokens = parsed.usageMetadata.candidatesTokenCount || state.outputTokens;
				}
				const candidate = parsed.candidates?.[0];
				if (!candidate) return;

				ensureClaudeMessageStart(emit);

				let sawToolCall = false;
				for (const part of candidate.content?.parts || []) {
					if (part.thought) continue;
					if (typeof part.text === 'string' && part.text.length > 0) {
						if (!state.textBlockStarted) {
							state.textBlockStarted = true;
							state.textBlockIndex = state.nextBlockIndex++;
							emit(
								formatSseEvent('content_block_start', {
									type: 'content_block_start',
									index: state.textBlockIndex,
									content_block: { type: 'text', text: '' },
								})
							);
						}
						emit(
							formatSseEvent('content_block_delta', {
								type: 'content_block_delta',
								index: state.textBlockIndex,
								delta: { type: 'text_delta', text: part.text },
							})
						);
					} else if (part.functionCall) {
						sawToolCall = true;
						closeClaudeTextBlockIfOpen(emit);
						const blockIndex = state.nextBlockIndex++;
						const callId = generateId('toolu');
						emit(
							formatSseEvent('content_block_start', {
								type: 'content_block_start',
								index: blockIndex,
								content_block: {
									type: 'tool_use',
									id: callId,
									name: part.functionCall.name,
									input: {},
								},
							})
						);
						emit(
							formatSseEvent('content_block_delta', {
								type: 'content_block_delta',
								index: blockIndex,
								delta: {
									type: 'input_json_delta',
									partial_json: JSON.stringify(part.functionCall.args || {}),
								},
							})
						);
						emit(
							formatSseEvent('content_block_stop', {
								type: 'content_block_stop',
								index: blockIndex,
							})
						);
					}
				}

				if (candidate.finishReason) {
					emitClaudeFinish(emit, geminiFinishToClaude(candidate.finishReason, sawToolCall));
				}
				return;
			}

			// 5. OpenAI -> Gemini
			if (sourceFormat === 'openai' && targetFormat === 'gemini') {
				if (parsed.usage) {
					state.inputTokens = parsed.usage.prompt_tokens ?? state.inputTokens;
					state.outputTokens = parsed.usage.completion_tokens ?? state.outputTokens;
				}
				const choice = parsed.choices?.[0];
				if (!choice) {
					if (parsed.usage && state.pendingGeminiFinish && !state.finished) {
						const finishReason = state.pendingGeminiFinish;
						state.pendingGeminiFinish = null;
						state.finished = true;
						emit(
							formatSseData({
								candidates: [
									{
										content: { role: 'model', parts: [] },
										finishReason,
										index: 0,
									},
								],
								usageMetadata: {
									promptTokenCount: state.inputTokens,
									candidatesTokenCount: state.outputTokens,
									totalTokenCount: state.inputTokens + state.outputTokens,
								},
							})
						);
					}
					return;
				}

				const delta = choice.delta || {};
				const parts = [];

				if (typeof delta.content === 'string' && delta.content.length > 0) {
					parts.push({ text: delta.content });
				}

				if (Array.isArray(delta.tool_calls)) {
					for (const tcDelta of delta.tool_calls) {
						const idx = tcDelta.index ?? 0;
						let entry = state.toolCalls.get(idx);
						if (!entry) {
							entry = { name: tcDelta.function?.name || '', argsBuffer: '' };
							state.toolCalls.set(idx, entry);
						} else if (tcDelta.function?.name) {
							entry.name = tcDelta.function.name;
						}
						if (tcDelta.function?.arguments) {
							entry.argsBuffer += tcDelta.function.arguments;
						}
					}
				}

				const candidate = {
					content: {
						role: 'model',
						parts,
					},
					index: 0,
				};

				if (choice.finish_reason) {
					for (const entry of state.toolCalls.values()) {
						if (entry.name) {
							parts.push({
								functionCall: {
									name: entry.name,
									args: safeJsonParse(entry.argsBuffer, {}),
								},
							});
						}
					}
					state.toolCalls.clear();
					const mappedFinish = openAIFinishToGemini(choice.finish_reason);
					if (parsed.usage) {
						candidate.finishReason = mappedFinish;
						state.finished = true;
					} else {
						// Hold finishReason briefly in case a trailing usage-only chunk arrives next
						state.pendingGeminiFinish = mappedFinish;
					}
				}

				if (parts.length === 0 && !candidate.finishReason) {
					return;
				}

				const payload = { candidates: [candidate] };
				if (state.inputTokens || state.outputTokens) {
					payload.usageMetadata = {
						promptTokenCount: state.inputTokens,
						candidatesTokenCount: state.outputTokens,
						totalTokenCount: state.inputTokens + state.outputTokens,
					};
				}
				emit(formatSseData(payload));
				return;
			}

			// 6. Claude -> Gemini
			if (sourceFormat === 'claude' && targetFormat === 'gemini') {
				const type = parsed.type || eventName;
				if (type === 'message_start') {
					state.inputTokens = parsed.message?.usage?.input_tokens || 0;
				} else if (type === 'content_block_start' && parsed.content_block?.type === 'tool_use') {
					state.claudeBlocks.set(parsed.index, {
						type: 'tool_use',
						name: parsed.content_block.name,
						inputJson: '',
					});
				} else if (type === 'content_block_delta') {
					if (parsed.delta?.type === 'text_delta' && parsed.delta.text) {
						emit(
							formatSseData({
								candidates: [
									{
										content: { role: 'model', parts: [{ text: parsed.delta.text }] },
										index: 0,
									},
								],
							})
						);
					} else if (parsed.delta?.type === 'input_json_delta') {
						const block = state.claudeBlocks.get(parsed.index);
						if (block) {
							block.inputJson += parsed.delta.partial_json || '';
						}
					}
				} else if (type === 'content_block_stop') {
					const block = state.claudeBlocks.get(parsed.index);
					if (block?.type === 'tool_use') {
						emit(
							formatSseData({
								candidates: [
									{
										content: {
											role: 'model',
											parts: [
												{
													functionCall: {
														name: block.name,
														args: safeJsonParse(block.inputJson, {}),
													},
												},
											],
										},
										index: 0,
									},
								],
							})
						);
						state.claudeBlocks.delete(parsed.index);
					}
				} else if (type === 'message_delta') {
					state.outputTokens = parsed.usage?.output_tokens ?? state.outputTokens;
					state.finished = true;
					emit(
						formatSseData({
							candidates: [
								{
									content: { role: 'model', parts: [] },
									finishReason: claudeStopToGemini(parsed.delta?.stop_reason),
									index: 0,
								},
							],
							usageMetadata: {
								promptTokenCount: state.inputTokens,
								candidatesTokenCount: state.outputTokens,
								totalTokenCount: state.inputTokens + state.outputTokens,
							},
						})
					);
				}
			}
		},

		flush(emit) {
			if (!state.finished) {
				if (targetFormat === 'openai') {
					state.finished = true;
					emit(formatSseData('[DONE]'));
				} else if (targetFormat === 'claude' && state.started) {
					emitClaudeFinish(emit, state.finishReason || 'end_turn');
				} else if (targetFormat === 'gemini' && state.pendingGeminiFinish) {
					const payload = {
						candidates: [
							{
								content: { role: 'model', parts: [] },
								finishReason: state.pendingGeminiFinish,
								index: 0,
							},
						],
					};
					if (state.inputTokens || state.outputTokens) {
						payload.usageMetadata = {
							promptTokenCount: state.inputTokens,
							candidatesTokenCount: state.outputTokens,
							totalTokenCount: state.inputTokens + state.outputTokens,
						};
					}
					state.pendingGeminiFinish = null;
					state.finished = true;
					emit(formatSseData(payload));
				}
			}
		},
	};
}

/**
 * Create a Web TransformStream converting SSE bytes from sourceFormat to targetFormat.
 * @param {string} sourceFormat
 * @param {string} targetFormat
 * @param {string} model
 * @returns {TransformStream<Uint8Array, Uint8Array>}
 */
export function createStreamTransformer(sourceFormat, targetFormat, model) {
	const decoder = new TextDecoder();
	const encoder = new TextEncoder();
	const converter = createConverterState(sourceFormat, targetFormat, model);
	let buffer = '';

	const processFrames = (controller, isFinal = false) => {
		const normalized = buffer.replace(/\r\n/g, '\n');
		const parts = normalized.split('\n\n');
		buffer = isFinal ? '' : parts.pop() || '';

		const frames = isFinal && normalized.trim() ? [...parts, buffer].filter(Boolean) : parts;

		for (const frame of frames) {
			const trimmed = frame.trim();
			if (!trimmed) continue;

			let eventName = '';
			const dataLines = [];

			for (const line of trimmed.split('\n')) {
				if (line.startsWith(':')) continue; // SSE comment
				if (line.startsWith('event:')) {
					eventName = line.slice(6).trim();
				} else if (line.startsWith('data:')) {
					dataLines.push(line.slice(5).trimStart());
				}
			}

			if (dataLines.length > 0) {
				const rawData = dataLines.join('\n');
				converter.handleEvent(eventName, rawData, (out) => {
					controller.enqueue(encoder.encode(out));
				});
			}
		}
	};

	return new TransformStream({
		transform(chunk, controller) {
			buffer += decoder.decode(chunk, { stream: true });
			processFrames(controller, false);
		},
		flush(controller) {
			buffer += decoder.decode();
			if (buffer.trim()) {
				processFrames(controller, true);
			}
			converter.flush((out) => {
				controller.enqueue(encoder.encode(out));
			});
		},
	});
}
