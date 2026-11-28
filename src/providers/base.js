/**
 * Shared helpers for upstream provider adapters
 */

import { ProviderError } from '../utils.js';

/**
 * Parse an error response from an upstream provider and throw a ProviderError
 * preserving the upstream HTTP status code.
 * @param {string} providerName
 * @param {Response} response
 * @returns {Promise<never>}
 */
export async function parseUpstreamError(providerName, response) {
	let errorBody = '';
	try {
		errorBody = await response.text();
	} catch {
		errorBody = response.statusText || 'Unknown upstream error';
	}

	let errorMessage = errorBody;
	let details = null;

	try {
		const errorJson = JSON.parse(errorBody);
		details = errorJson;
		errorMessage =
			errorJson?.error?.message ||
			errorJson?.message ||
			(typeof errorJson?.error === 'string' ? errorJson.error : null) ||
			errorBody;
	} catch {
		// Non-JSON upstream error body
	}

	const status = response.status >= 400 ? response.status : 502;
	throw new ProviderError(status, `${providerName} API error: ${errorMessage || response.statusText}`, providerName, details);
}

/**
 * Append query parameters to a URL without clobbering existing query params.
 * @param {string} baseUrl
 * @param {Object} query
 * @returns {string}
 */
export function appendQueryParams(baseUrl, query = {}) {
	const entries = Object.entries(query || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
	if (entries.length === 0) {
		return baseUrl;
	}

	const url = new URL(baseUrl);
	for (const [key, value] of entries) {
		url.searchParams.set(key, String(value));
	}
	return url.toString();
}
