/**
 * Shared helpers for protocol format converters
 */

/**
 * Parse a base64 data URL (e.g. data:image/png;base64,...).
 * @param {string} url
 * @returns {{ mediaType: string, data: string }|null}
 */
export function parseDataUrl(url) {
	if (typeof url !== 'string') return null;
	const match = url.match(/^data:([^;]+);base64,(.+)$/i);
	if (!match) return null;
	return {
		mediaType: match[1],
		data: match[2],
	};
}

/**
 * Sanitize JSON schema objects for Gemini function declarations.
 * Removes unsupported schema keywords ($schema, $id, $defs, additionalProperties)
 * while preserving user-defined property names inside `properties` maps.
 * @param {*} schema
 * @param {boolean} [isPropertiesMap]
 * @returns {*}
 */
export function sanitizeGeminiSchema(schema, isPropertiesMap = false) {
	if (schema === null || typeof schema !== 'object') {
		return schema;
	}
	if (Array.isArray(schema)) {
		return schema.map((item) => sanitizeGeminiSchema(item, false));
	}
	const cleaned = {};
	for (const [key, value] of Object.entries(schema)) {
		if (!isPropertiesMap && (key === '$schema' || key === '$id' || key === '$defs' || key === 'additionalProperties')) {
			continue;
		}
		if (!isPropertiesMap && key === 'properties' && value && typeof value === 'object' && !Array.isArray(value)) {
			cleaned[key] = sanitizeGeminiSchema(value, true);
		} else {
			cleaned[key] = sanitizeGeminiSchema(value, false);
		}
	}
	return cleaned;
}

/**
 * Merge consecutive Gemini contents that share the same role so user/model turns alternate.
 * @param {Array<Object>} contents
 * @returns {Array<Object>}
 */
export function mergeConsecutiveGeminiContents(contents) {
	const merged = [];
	for (const item of contents) {
		if (!item) continue;
		const parts = Array.isArray(item.parts) ? item.parts : [{ text: '' }];
		const prev = merged[merged.length - 1];
		if (prev && prev.role === item.role) {
			prev.parts = prev.parts.concat(parts);
		} else {
			merged.push({
				role: item.role,
				parts: [...parts],
			});
		}
	}
	return merged;
}

/**
 * Extract plain text from string or structured content blocks.
 * @param {string|Array|Object} content
 * @returns {string}
 */
export function normalizeContentToText(content) {
	if (typeof content === 'string') return content;
	if (!Array.isArray(content)) return '';
	return content
		.filter((part) => part && (part.type === 'text' || typeof part.text === 'string'))
		.map((part) => part.text || '')
		.join('');
}

/**
 * Merge consecutive Claude messages that share the same role so turns strictly alternate.
 * @param {Array<Object>} messages
 * @returns {Array<Object>}
 */
export function mergeConsecutiveClaudeMessages(messages) {
	const merged = [];
	for (const msg of messages) {
		if (!msg) continue;
		const normalizedContent = Array.isArray(msg.content)
			? msg.content
			: [{ type: 'text', text: String(msg.content ?? '') }];

		const prev = merged[merged.length - 1];
		if (prev && prev.role === msg.role) {
			prev.content = prev.content.concat(normalizedContent);
		} else {
			merged.push({
				role: msg.role,
				content: normalizedContent,
			});
		}
	}

	// Simplify single text-only blocks back to string when safe
	return merged.map((msg) => {
		if (msg.content.length === 1 && msg.content[0].type === 'text') {
			return { role: msg.role, content: msg.content[0].text };
		}
		return msg;
	});
}

/**
 * Map Claude stop_reason to OpenAI finish_reason.
 * @param {string|null|undefined} reason
 * @returns {string}
 */
export function claudeStopToOpenAI(reason) {
	switch (reason) {
		case 'end_turn':
		case 'stop_sequence':
			return 'stop';
		case 'max_tokens':
			return 'length';
		case 'tool_use':
			return 'tool_calls';
		default:
			return reason || 'stop';
	}
}

/**
 * Map OpenAI finish_reason to Claude stop_reason.
 * @param {string|null|undefined} reason
 * @returns {string}
 */
export function openAIFinishToClaude(reason) {
	switch (reason) {
		case 'stop':
			return 'end_turn';
		case 'length':
			return 'max_tokens';
		case 'tool_calls':
		case 'function_call':
			return 'tool_use';
		default:
			return reason || 'end_turn';
	}
}

/**
 * Map Gemini finishReason to OpenAI finish_reason.
 * @param {string|null|undefined} reason
 * @param {boolean} [hasToolCalls]
 * @returns {string}
 */
export function geminiFinishToOpenAI(reason, hasToolCalls = false) {
	if (hasToolCalls) return 'tool_calls';
	switch (reason) {
		case 'STOP':
			return 'stop';
		case 'MAX_TOKENS':
			return 'length';
		case 'SAFETY':
		case 'RECITATION':
		case 'BLOCKLIST':
		case 'PROHIBITED_CONTENT':
			return 'content_filter';
		default:
			return reason ? reason.toLowerCase() : 'stop';
	}
}

/**
 * Map OpenAI finish_reason to Gemini finishReason.
 * @param {string|null|undefined} reason
 * @returns {string}
 */
export function openAIFinishToGemini(reason) {
	switch (reason) {
		case 'stop':
		case 'tool_calls':
			return 'STOP';
		case 'length':
			return 'MAX_TOKENS';
		case 'content_filter':
			return 'SAFETY';
		default:
			return reason ? reason.toUpperCase() : 'STOP';
	}
}

/**
 * Map Gemini finishReason to Claude stop_reason.
 * @param {string|null|undefined} reason
 * @param {boolean} [hasToolUse]
 * @returns {string}
 */
export function geminiFinishToClaude(reason, hasToolUse = false) {
	if (hasToolUse) return 'tool_use';
	switch (reason) {
		case 'STOP':
			return 'end_turn';
		case 'MAX_TOKENS':
			return 'max_tokens';
		default:
			return 'end_turn';
	}
}

/**
 * Map Claude stop_reason to Gemini finishReason.
 * @param {string|null|undefined} reason
 * @returns {string}
 */
export function claudeStopToGemini(reason) {
	switch (reason) {
		case 'end_turn':
		case 'stop_sequence':
		case 'tool_use':
			return 'STOP';
		case 'max_tokens':
			return 'MAX_TOKENS';
		default:
			return 'STOP';
	}
}
