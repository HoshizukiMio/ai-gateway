/**
 * Anthropic Claude Provider Adapter
 * Handles communication with Anthropic Claude API
 */

import { getProvider } from '../config.js';
import { parseUpstreamError, appendQueryParams } from './base.js';

/**
 * Resolve upstream endpoint for Claude.
 * Maps cross-format POST paths (e.g. /v1/chat/completions) to /v1/messages.
 * @param {Object} config
 * @param {string} endpoint
 * @param {string} sourceFormat
 * @param {string} method
 * @returns {string}
 */
export function resolveEndpoint(config, endpoint = '/v1/messages', sourceFormat = 'claude', method = 'POST') {
	const normalizedMethod = method.toUpperCase();

	if (normalizedMethod === 'GET') {
		if (endpoint === '/v1beta/models' && config.endpoints.models) {
			return config.endpoints.models;
		}
		return endpoint;
	}

	if (sourceFormat !== 'claude') {
		return config.endpoints.messages || '/v1/messages';
	}

	return endpoint;
}

/**
 * Make a request to Claude API.
 * @param {Object|null} requestBody
 * @param {string} apiKey
 * @param {string} endpoint
 * @param {Object} [options]
 * @returns {Promise<Response>}
 */
export async function makeRequest(requestBody, apiKey, endpoint = '/v1/messages', options = {}) {
	const config = getProvider('claude');
	const method = (options.method || 'POST').toUpperCase();
	const sourceFormat = options.sourceFormat || 'claude';
	const resolvedEndpoint = resolveEndpoint(config, endpoint, sourceFormat, method);
	const url = appendQueryParams(config.baseURL + resolvedEndpoint, options.query);

	const forwardedHeaders = {};
	if (options.extraHeaders) {
		for (const key of ['anthropic-version', 'anthropic-beta']) {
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
 * Process response from Claude.
 * @param {Response} response
 * @returns {Promise<Object>}
 */
export async function processResponse(response) {
	if (!response.ok) {
		return await parseUpstreamError('claude', response);
	}

	return await response.json();
}
