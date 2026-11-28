/**
 * OpenAI & OpenAI-Compatible Provider Adapter
 * Handles communication with OpenAI and all OpenAI-compatible APIs.
 */

import { getProvider } from '../config.js';
import { parseUpstreamError, appendQueryParams } from './base.js';

/**
 * Resolve the upstream endpoint path for OpenAI-compatible providers.
 * Maps canonical /v1/* paths to provider-specific versions (e.g., GLM /v4, Volcengine /v3, ERNIE /v2, Perplexity /chat/completions).
 * @param {Object} config
 * @param {string} endpoint
 * @param {string} sourceFormat
 * @param {string} method
 * @returns {string}
 */
export function resolveEndpoint(config, endpoint = '/v1/chat/completions', sourceFormat = 'openai', method = 'POST') {
	const normalizedMethod = method.toUpperCase();

	if (normalizedMethod === 'GET') {
		if ((endpoint === '/v1/models' || endpoint === '/v1beta/models') && config.endpoints.models) {
			return config.endpoints.models;
		}
		return endpoint;
	}

	if (sourceFormat !== 'openai') {
		return config.endpoints.chatCompletions || '/v1/chat/completions';
	}

	if (endpoint === '/v1/chat/completions' && config.endpoints.chatCompletions) {
		return config.endpoints.chatCompletions;
	}
	if (endpoint === '/v1/embeddings' && config.endpoints.embeddings) {
		return config.endpoints.embeddings;
	}
	if (endpoint === '/v1/models' && config.endpoints.models) {
		return config.endpoints.models;
	}

	return endpoint;
}

/**
 * Make a request to an OpenAI-compatible API.
 * @param {string} providerName
 * @param {Object|null} requestBody
 * @param {string} apiKey
 * @param {string} endpoint
 * @param {Object} [options]
 * @returns {Promise<Response>}
 */
export async function makeRequest(providerName, requestBody, apiKey, endpoint = '/v1/chat/completions', options = {}) {
	const config = getProvider(providerName);
	if (!config) {
		throw new Error(`Unknown provider: ${providerName}`);
	}

	const method = (options.method || 'POST').toUpperCase();
	const sourceFormat = options.sourceFormat || 'openai';
	const resolvedEndpoint = resolveEndpoint(config, endpoint, sourceFormat, method);
	const url = appendQueryParams(config.baseURL + resolvedEndpoint, options.query);

	const forwardedHeaders = {};
	if (options.extraHeaders) {
		for (const key of ['openai-organization', 'openai-project', 'http-referer', 'x-title']) {
			if (options.extraHeaders[key]) {
				forwardedHeaders[key] = options.extraHeaders[key];
			}
		}
	}

	const headers = {
		...config.requiredHeaders,
		...forwardedHeaders,
		[config.authHeader]: config.authPrefix + apiKey,
	};

	const fetchOptions = { method, headers };

	if (method === 'GET' || method === 'HEAD') {
		delete headers['Content-Type'];
	} else {
		fetchOptions.body = JSON.stringify(requestBody || {});
	}

	return await fetch(url, fetchOptions);
}

/**
 * Process response from an OpenAI-compatible API.
 * @param {Response} response
 * @param {string} [providerName]
 * @returns {Promise<Object>}
 */
export async function processResponse(response, providerName = 'openai') {
	if (!response.ok) {
		return await parseUpstreamError(providerName, response);
	}

	return await response.json();
}
