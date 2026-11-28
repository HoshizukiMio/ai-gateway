/**
 * Request router for the AI Gateway
 * Parses URLs in the format: /[format]/[provider]/[endpoint]
 */

import { isValidFormat, isValidProvider, getAllFormats, getAllProviders } from './config.js';
import { extractApiKey } from './utils.js';

/**
 * Parse the request URL and extract routing information.
 * @param {URL} url
 * @returns {Object}
 */
export function parseRoute(url) {
	const pathname = url.pathname;

	// Guard against path traversal or encoded traversal sequences
	let decodedPath = pathname;
	try {
		decodedPath = decodeURIComponent(pathname);
	} catch {
		return {
			valid: false,
			status: 400,
			code: 'invalid_request',
			error: 'Malformed URL path encoding.',
		};
	}

	if (decodedPath.includes('..') || decodedPath.includes('\\') || decodedPath.includes('\0')) {
		return {
			valid: false,
			status: 400,
			code: 'invalid_request',
			error: 'Invalid path: path traversal is not allowed.',
		};
	}

	const parts = pathname.replace(/^\/+/, '').split('/').filter(Boolean);
	if (parts.length < 3) {
		return {
			valid: false,
			status: 400,
			code: 'invalid_request',
			error: 'Invalid URL format. Expected: /[format]/[provider]/[endpoint]',
		};
	}

	const [rawFormat, rawProvider, ...endpointParts] = parts;
	const format = rawFormat.toLowerCase();
	const provider = rawProvider.toLowerCase();
	const endpoint = '/' + endpointParts.join('/');

	if (!isValidFormat(format)) {
		return {
			valid: false,
			status: 400,
			code: 'unsupported_format',
			error: `Unsupported format: ${rawFormat}. Supported formats: ${getAllFormats().join(', ')}`,
		};
	}

	if (!isValidProvider(provider)) {
		return {
			valid: false,
			status: 400,
			code: 'unsupported_provider',
			error: `Unsupported provider: ${rawProvider}. Supported providers: ${getAllProviders().join(', ')}`,
		};
	}

	const query = Object.fromEntries(url.searchParams);
	delete query.key;

	return {
		valid: true,
		format,
		provider,
		endpoint,
		query,
	};
}

/**
 * Validate HTTP method and API key on the incoming request.
 * @param {Request} request
 * @returns {Object}
 */
export function validateRequest(request) {
	const method = request.method.toUpperCase();
	if (!['GET', 'POST', 'OPTIONS'].includes(method)) {
		return {
			valid: false,
			status: 405,
			code: 'method_not_allowed',
			error: `Unsupported HTTP method: ${method}. Allowed methods: GET, POST, OPTIONS`,
		};
	}

	const apiKey = extractApiKey(request);
	if (!apiKey) {
		return {
			valid: false,
			status: 401,
			code: 'missing_api_key',
			error: 'Missing API key. Provide via Authorization, x-api-key, x-goog-api-key header, or ?key= query param.',
		};
	}

	const extraHeaders = {};
	const anthropicVersion = request.headers.get('anthropic-version');
	if (anthropicVersion) {
		extraHeaders['anthropic-version'] = anthropicVersion;
	}
	const anthropicBeta = request.headers.get('anthropic-beta');
	if (anthropicBeta) {
		extraHeaders['anthropic-beta'] = anthropicBeta;
	}

	return {
		valid: true,
		apiKey,
		method,
		extraHeaders,
	};
}

/**
 * Parse and validate the complete request.
 * @param {Request} request
 * @returns {Object}
 */
export function routeRequest(request) {
	const url = new URL(request.url);

	const route = parseRoute(url);
	if (!route.valid) {
		return route;
	}

	const validation = validateRequest(request);
	if (!validation.valid) {
		return validation;
	}

	return {
		valid: true,
		format: route.format,
		provider: route.provider,
		endpoint: route.endpoint,
		query: route.query,
		apiKey: validation.apiKey,
		method: validation.method,
		extraHeaders: validation.extraHeaders,
	};
}
