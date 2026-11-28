/**
 * Format Handler Registry
 * Central dispatcher for request, response, and SSE stream format conversions.
 */

import { getProvider } from '../config.js';
import * as openaiFormat from './openai.js';
import * as geminiFormat from './gemini.js';
import * as claudeFormat from './claude.js';
import { createStreamTransformer } from './stream.js';

const formatHandlers = {
	openai: openaiFormat,
	gemini: geminiFormat,
	claude: claudeFormat,
};

/**
 * Resolve a provider name or format name into a canonical format key.
 * E.g. 'deepseek' -> 'openai', 'qwen' -> 'openai', 'claude' -> 'claude'.
 * @param {string} providerOrFormat
 * @returns {string}
 */
export function resolveFormat(providerOrFormat) {
	if (!providerOrFormat) return '';
	const provider = getProvider(providerOrFormat);
	if (provider?.nativeFormat) {
		return provider.nativeFormat;
	}
	return providerOrFormat.toLowerCase();
}

/**
 * Get format handler for a specific format or provider.
 * @param {string} formatOrProvider
 * @returns {Object|undefined}
 */
export function getFormatHandler(formatOrProvider) {
	return formatHandlers[resolveFormat(formatOrProvider)];
}

/**
 * Convert request from sourceFormat to targetProvider's native format.
 * @param {Object} request
 * @param {string} sourceFormat
 * @param {string} targetProvider
 * @returns {Object}
 */
export function convertRequest(request, sourceFormat, targetProvider) {
	const handler = getFormatHandler(sourceFormat);
	if (!handler) {
		throw new Error(`Unknown source format: ${sourceFormat}`);
	}

	const targetFormat = resolveFormat(targetProvider);
	return handler.convertRequest(request, targetFormat);
}

/**
 * Convert response from sourceProvider's native format to targetFormat.
 * @param {Object} response
 * @param {string} sourceProvider
 * @param {string} targetFormat
 * @param {string} model
 * @returns {Object}
 */
export function convertResponse(response, sourceProvider, targetFormat, model) {
	const handler = getFormatHandler(targetFormat);
	if (!handler) {
		throw new Error(`Unknown target format: ${targetFormat}`);
	}

	const sourceNativeFormat = resolveFormat(sourceProvider);
	return handler.convertResponse(response, sourceNativeFormat, model);
}

export { createStreamTransformer };
