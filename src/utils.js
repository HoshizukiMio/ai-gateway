/**
 * Utility functions for the AI Gateway
 */

const CORS_HEADERS = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
	'Access-Control-Allow-Headers': '*',
};

/**
 * Structured error representing an upstream provider failure.
 */
export class ProviderError extends Error {
	/**
	 * @param {number} status
	 * @param {string} message
	 * @param {string} provider
	 * @param {*} [details]
	 */
	constructor(status, message, provider = 'unknown', details = null) {
		super(message);
		this.name = 'ProviderError';
		this.status = status;
		this.provider = provider;
		this.details = details;
	}
}

/**
 * Extract API key from request headers or query string.
 * Supports Authorization (Bearer), x-api-key, x-goog-api-key, and ?key=.
 * @param {Request} request
 * @returns {string|null}
 */
export function extractApiKey(request) {
	const headers = request.headers;

	const authHeader = headers.get('Authorization');
	if (authHeader) {
		const trimmed = authHeader.trim();
		if (/^Bearer\s+/i.test(trimmed)) {
			const token = trimmed.replace(/^Bearer\s+/i, '').trim();
			return token || null;
		}
		return trimmed || null;
	}

	const apiKeyHeader = headers.get('x-api-key');
	if (apiKeyHeader && apiKeyHeader.trim()) {
		return apiKeyHeader.trim();
	}

	const googApiKey = headers.get('x-goog-api-key');
	if (googApiKey && googApiKey.trim()) {
		return googApiKey.trim();
	}

	try {
		const url = new URL(request.url);
		const queryKey = url.searchParams.get('key');
		if (queryKey && queryKey.trim()) {
			return queryKey.trim();
		}
	} catch {
		// Ignore malformed URLs
	}

	return null;
}

/**
 * Create a standardized JSON error response with CORS headers.
 * @param {number} status
 * @param {string} message
 * @param {string} code
 * @param {Object} extra
 * @returns {Response}
 */
export function createErrorResponse(status, message, code = 'error', extra = {}) {
	return new Response(
		JSON.stringify({
			error: {
				message,
				code,
				status,
				...extra,
			},
		}),
		{
			status,
			headers: {
				'Content-Type': 'application/json; charset=utf-8',
				...CORS_HEADERS,
			},
		}
	);
}

/**
 * Create a JSON response with CORS headers.
 * @param {*} data
 * @param {number} status
 * @returns {Response}
 */
export function createJsonResponse(data, status = 200) {
	return new Response(JSON.stringify(data), {
		status,
		headers: {
			'Content-Type': 'application/json; charset=utf-8',
			...CORS_HEADERS,
		},
	});
}

/**
 * Create a CORS preflight response.
 * @returns {Response}
 */
export function createCorsResponse() {
	return new Response(null, {
		status: 204,
		headers: {
			...CORS_HEADERS,
			'Access-Control-Max-Age': '86400',
		},
	});
}

/**
 * Clone a Response with CORS headers added.
 * @param {Response} response
 * @param {Object} [extraHeaders]
 * @returns {Response}
 */
export function addCorsHeaders(response, extraHeaders = {}) {
	const newHeaders = new Headers(response.headers);
	Object.entries(CORS_HEADERS).forEach(([k, v]) => newHeaders.set(k, v));
	Object.entries(extraHeaders).forEach(([k, v]) => newHeaders.set(k, v));

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers: newHeaders,
	});
}

/**
 * Parse request body as JSON when applicable.
 * Returns {} for GET/HEAD or empty bodies.
 * @param {Request} request
 * @returns {Promise<Object>}
 */
export async function parseRequestBody(request) {
	const method = (request.method || 'GET').toUpperCase();
	if (method === 'GET' || method === 'HEAD') {
		return {};
	}

	let text;
	try {
		text = await request.text();
	} catch {
		throw new Error('Failed to read request body');
	}

	if (!text || !text.trim()) {
		return {};
	}

	try {
		const parsed = JSON.parse(text);
		if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw new Error('Request body must be a JSON object');
		}
		return parsed;
	} catch (err) {
		if (err.message === 'Request body must be a JSON object') {
			throw err;
		}
		throw new Error('Invalid JSON in request body');
	}
}

/**
 * Build URL with query parameters.
 * @param {string} baseUrl
 * @param {Object} params
 * @returns {string}
 */
export function buildUrl(baseUrl, params = {}) {
	const url = new URL(baseUrl);
	Object.entries(params).forEach(([key, value]) => {
		if (value !== undefined && value !== null && value !== '') {
			url.searchParams.set(key, String(value));
		}
	});
	return url.toString();
}

/**
 * Determine whether the request expects an SSE stream.
 * @param {Object} body
 * @param {string} [endpoint]
 * @returns {boolean}
 */
export function isStreamingRequest(body, endpoint = '') {
	return Boolean(body?.stream === true || endpoint.includes(':streamGenerateContent'));
}

/**
 * Extract model name from Gemini-style endpoints such as /v1beta/models/gemini-2.5-flash:generateContent.
 * @param {string} endpoint
 * @returns {string|null}
 */
export function extractModelFromEndpoint(endpoint = '') {
	const match = endpoint.match(/\/models\/([^/:]+)/);
	if (!match || !match[1] || match[1] === '{model}') {
		return null;
	}
	try {
		return decodeURIComponent(match[1]);
	} catch {
		return match[1];
	}
}

/**
 * Generate a collision-resistant ID.
 * @param {string} prefix
 * @returns {string}
 */
export function generateId(prefix = 'chatcmpl') {
	const raw =
		typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
			? crypto.randomUUID().replace(/-/g, '')
			: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
	return `${prefix}-${raw.slice(0, 24)}`;
}

/**
 * Safely parse JSON with a fallback value.
 * @param {string} str
 * @param {*} fallback
 * @returns {*}
 */
export function safeJsonParse(str, fallback = {}) {
	if (typeof str !== 'string') return str ?? fallback;
	try {
		return JSON.parse(str);
	} catch {
		return fallback;
	}
}

/**
 * Escape HTML special characters for safe template rendering.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
	return String(str ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * Replace template variables in a string.
 * @param {string} template
 * @param {Object} vars
 * @returns {string}
 */
export function replaceTemplateVars(template, vars) {
	let result = template;
	Object.entries(vars).forEach(([key, value]) => {
		result = result.replace(`{${key}}`, value);
	});
	return result;
}

/**
 * Validate that required fields exist in an object.
 * @param {Object} obj
 * @param {string[]} requiredFields
 */
export function validateRequiredFields(obj, requiredFields) {
	for (const field of requiredFields) {
		if (!(field in obj) || obj[field] === undefined || obj[field] === null) {
			throw new Error(`Missing required field: ${field}`);
		}
	}
}

/**
 * Deep clone a JSON-serializable object.
 * @param {Object} obj
 * @returns {Object}
 */
export function deepClone(obj) {
	return JSON.parse(JSON.stringify(obj));
}
