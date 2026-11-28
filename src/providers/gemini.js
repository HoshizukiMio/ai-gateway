/**
 * Google Gemini Provider Adapter
 * Handles communication with Google Gemini API
 */

import { getProvider } from '../config.js';
import { replaceTemplateVars } from '../utils.js';
import { parseUpstreamError, appendQueryParams } from './base.js';

/**
 * Resolve upstream endpoint for Google Gemini.
 * Handles cross-format calls, {model} templates, shorthand actions, and SSE streaming upgrades.
 * @param {Object} config
 * @param {string} endpoint
 * @param {string} sourceFormat
 * @param {string} method
 * @param {string} model
 * @param {boolean} isStreaming
 * @returns {string}
 */
export function resolveEndpoint(
	config,
	endpoint = '/v1beta/models/{model}:generateContent',
	sourceFormat = 'gemini',
	method = 'POST',
	model = 'gemini-2.5-flash',
	isStreaming = false
) {
	const normalizedMethod = method.toUpperCase();
	const encodedModel = encodeURIComponent(model || config.defaultModel);

	if (normalizedMethod === 'GET') {
		if (endpoint === '/v1/models') {
			return config.endpoints.models || '/v1beta/models';
		}
		if (endpoint.includes('{model}')) {
			return replaceTemplateVars(endpoint, { model: encodedModel });
		}
		return endpoint;
	}

	const defaultAction = isStreaming ? 'streamGenerateContent' : 'generateContent';

	if (sourceFormat !== 'gemini') {
		return `/v1beta/models/${encodedModel}:${defaultAction}`;
	}

	// Standard Gemini path: /v1beta/models/{model}:action or /v1beta/models/gemini-2.5-flash:generateContent
	const fullMatch = endpoint.match(/^\/(v1|v1beta)\/models\/([^/:]+):([a-zA-Z]+)$/);
	if (fullMatch) {
		const [, version, rawModel, rawAction] = fullMatch;
		const resolvedModel = rawModel === '{model}' ? encodedModel : rawModel;
		const resolvedAction = isStreaming && rawAction === 'generateContent' ? 'streamGenerateContent' : rawAction;
		return `/${version}/models/${resolvedModel}:${resolvedAction}`;
	}

	if (endpoint.includes('{model}')) {
		let resolved = replaceTemplateVars(endpoint, { model: encodedModel });
		if (isStreaming && resolved.endsWith(':generateContent')) {
			resolved = resolved.replace(/:generateContent$/, ':streamGenerateContent');
		}
		return resolved;
	}

	// Shorthand paths like /v1beta/generateContent or /v1beta/:streamGenerateContent
	const actionMatch = endpoint.match(/\/:?([a-zA-Z]+)$/);
	if (actionMatch) {
		let action = actionMatch[1];
		if (isStreaming && action === 'generateContent') {
			action = 'streamGenerateContent';
		}
		return `/v1beta/models/${encodedModel}:${action}`;
	}

	return `/v1beta/models/${encodedModel}:${defaultAction}`;
}

/**
 * Make a request to Gemini API.
 * Uses x-goog-api-key header instead of query parameter for better security.
 * @param {Object|null} requestBody
 * @param {string} apiKey
 * @param {string} endpoint
 * @param {string} model
 * @param {Object} [options]
 * @returns {Promise<Response>}
 */
export async function makeRequest(
	requestBody,
	apiKey,
	endpoint = '/v1beta/models/{model}:generateContent',
	model = 'gemini-2.5-flash',
	options = {}
) {
	const config = getProvider('gemini');
	const method = (options.method || 'POST').toUpperCase();
	const sourceFormat = options.sourceFormat || 'gemini';
	const isStreaming = Boolean(options.isStreaming);

	const finalEndpoint = resolveEndpoint(config, endpoint, sourceFormat, method, model, isStreaming);
	const query = { ...(options.query || {}) };

	if (method === 'POST' && (isStreaming || finalEndpoint.includes(':streamGenerateContent')) && !query.alt) {
		query.alt = 'sse';
	}

	const url = appendQueryParams(config.baseURL + finalEndpoint, query);

	const headers = {
		...config.requiredHeaders,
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
 * Process response from Gemini.
 * @param {Response} response
 * @returns {Promise<Object>}
 */
export async function processResponse(response) {
	if (!response.ok) {
		return await parseUpstreamError('gemini', response);
	}

	return await response.json();
}

/**
 * Handle streaming response from Gemini.
 * @param {Response} response
 * @returns {ReadableStream}
 */
export function handleStream(response) {
	return response.body;
}
