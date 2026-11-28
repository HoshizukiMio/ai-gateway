/**
 * Provider Registry
 * Central dispatcher for provider operations based on nativeFormat in config.js
 */

import { getProvider } from '../config.js';
import * as openaiProvider from './openai.js';
import * as geminiProvider from './gemini.js';
import * as claudeProvider from './claude.js';

const formatAdapters = {
	openai: openaiProvider,
	gemini: geminiProvider,
	claude: claudeProvider,
};

/**
 * Get provider adapter for a provider name.
 * @param {string} providerName
 * @returns {Object|null}
 */
export function getProviderAdapter(providerName) {
	const config = getProvider(providerName);
	if (!config) {
		return null;
	}
	return formatAdapters[config.nativeFormat] || openaiProvider;
}

/**
 * Make request to an upstream provider.
 * @param {string} providerName
 * @param {Object|null} requestBody
 * @param {string} apiKey
 * @param {string} endpoint
 * @param {string|null} model
 * @param {Object} [options]
 * @returns {Promise<Response>}
 */
export async function makeProviderRequest(providerName, requestBody, apiKey, endpoint, model, options = {}) {
	const config = getProvider(providerName);
	const adapter = getProviderAdapter(providerName);

	if (!config || !adapter) {
		throw new Error(`Unknown provider: ${providerName}`);
	}

	if (config.nativeFormat === 'openai') {
		return await adapter.makeRequest(providerName, requestBody, apiKey, endpoint, options);
	}

	if (config.nativeFormat === 'gemini') {
		return await adapter.makeRequest(requestBody, apiKey, endpoint, model, options);
	}

	return await adapter.makeRequest(requestBody, apiKey, endpoint, options);
}

/**
 * Process non-streaming provider response.
 * @param {string} providerName
 * @param {Response} response
 * @returns {Promise<Object>}
 */
export async function processProviderResponse(providerName, response) {
	const config = getProvider(providerName);
	const adapter = getProviderAdapter(providerName);

	if (!config || !adapter) {
		throw new Error(`Unknown provider: ${providerName}`);
	}

	if (config.nativeFormat === 'openai') {
		return await adapter.processResponse(response, providerName);
	}

	return await adapter.processResponse(response);
}
