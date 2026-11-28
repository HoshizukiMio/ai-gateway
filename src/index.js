/**
 * AI Gateway - Multi-provider, multi-format AI model gateway
 *
 * Cloudflare Worker providing a unified proxy to 16 AI providers
 * with bidirectional request, response, and SSE streaming format conversion.
 *
 * URL Pattern: /[format]/[provider]/[endpoint]
 * Example: /openai/claude/v1/chat/completions
 */

import { routeRequest } from './router.js';
import { convertRequest, convertResponse, createStreamTransformer } from './formats/index.js';
import { makeProviderRequest, processProviderResponse } from './providers/index.js';
import {
	ProviderError,
	createErrorResponse,
	createJsonResponse,
	createCorsResponse,
	addCorsHeaders,
	parseRequestBody,
	isStreamingRequest,
	extractModelFromEndpoint,
	deepClone,
} from './utils.js';
import { PROVIDERS, getProvider, getAllProviders, getAllFormats, getEndpointMethod } from './config.js';
import { generateUI } from './ui.js';

const GATEWAY_VERSION = '2.0.0';

/**
 * Main request handler.
 */
export default {
	async fetch(request, env, ctx) {
		if (request.method === 'OPTIONS') {
			return createCorsResponse();
		}

		const url = new URL(request.url);

		// Web UI
		if (url.pathname === '/' || url.pathname === '') {
			const html = generateUI(PROVIDERS);
			return new Response(html, {
				headers: {
					'Content-Type': 'text/html; charset=UTF-8',
				},
			});
		}

		// Health check endpoint
		if (url.pathname === '/health') {
			return createJsonResponse({
				status: 'ok',
				service: 'ai-gateway',
				version: GATEWAY_VERSION,
				timestamp: new Date().toISOString(),
				providers: getAllProviders().length,
				formats: getAllFormats(),
			});
		}

		// Providers metadata endpoint
		if (url.pathname === '/api/providers') {
			const providers = Object.fromEntries(
				Object.entries(PROVIDERS).map(([key, cfg]) => [
					key,
					{
						name: cfg.name,
						region: cfg.region,
						baseURL: cfg.baseURL,
						nativeFormat: cfg.nativeFormat,
						defaultModel: cfg.defaultModel,
						authHeader: cfg.authHeader,
						authPrefix: cfg.authPrefix,
						docsURL: cfg.docsURL,
						endpoints: Object.entries(cfg.endpoints).map(([name, path]) => ({
							name,
							path,
							method: getEndpointMethod(name, path),
						})),
					},
				])
			);

			return createJsonResponse({
				version: GATEWAY_VERSION,
				formats: getAllFormats(),
				providers,
			});
		}

		try {
			const route = routeRequest(request);
			if (!route.valid) {
				return createErrorResponse(route.status || 400, route.error, route.code || 'invalid_request');
			}

			const { format, provider, endpoint, query, apiKey, method, extraHeaders } = route;
			const providerConfig = getProvider(provider);
			const nativeFormat = providerConfig.nativeFormat;

			// Handle GET endpoints (e.g. /v1/models, /v1beta/models)
			if (method === 'GET') {
				let providerResponse;
				try {
					providerResponse = await makeProviderRequest(provider, null, apiKey, endpoint, null, {
						method: 'GET',
						query,
						sourceFormat: format,
						extraHeaders,
					});
				} catch (error) {
					return createErrorResponse(502, 'Provider request failed: ' + error.message, 'provider_error', { provider });
				}

				if (!providerResponse.ok) {
					try {
						await processProviderResponse(provider, providerResponse);
					} catch (error) {
						const status = error instanceof ProviderError ? error.status : 502;
						return createErrorResponse(status, error.message, 'provider_error', { provider });
					}
				}

				const bodyText = await providerResponse.text();
				const contentType = providerResponse.headers.get('Content-Type') || 'application/json; charset=utf-8';
				return addCorsHeaders(
					new Response(bodyText, {
						status: providerResponse.status,
						headers: { 'Content-Type': contentType },
					})
				);
			}

			// Parse POST body
			let requestBody;
			try {
				requestBody = await parseRequestBody(request);
			} catch (error) {
				return createErrorResponse(400, 'Invalid request body: ' + error.message, 'invalid_request_body');
			}

			const model = requestBody.model || extractModelFromEndpoint(endpoint) || providerConfig.defaultModel;
			const isStreaming = isStreamingRequest(requestBody, endpoint);
			const needsConversion = format !== nativeFormat;

			// Convert request format when source format differs from provider's native format
			let convertedRequest;
			try {
				if (needsConversion) {
					convertedRequest = convertRequest(requestBody, format, provider);
					if (!convertedRequest.model && nativeFormat !== 'gemini') {
						convertedRequest.model = model;
					}
				} else {
					convertedRequest = deepClone(requestBody);
					if (
						!convertedRequest.model &&
						nativeFormat !== 'gemini' &&
						(endpoint.includes('chat/completions') || endpoint.includes('/messages'))
					) {
						convertedRequest.model = model;
					}
				}
			} catch (error) {
				return createErrorResponse(400, 'Format conversion error: ' + error.message, 'conversion_error');
			}

			// Make request to target provider
			let providerResponse;
			try {
				providerResponse = await makeProviderRequest(provider, convertedRequest, apiKey, endpoint, model, {
					method: 'POST',
					query,
					sourceFormat: format,
					isStreaming,
					extraHeaders,
				});
			} catch (error) {
				return createErrorResponse(502, 'Provider request failed: ' + error.message, 'provider_error', { provider });
			}

			// Always inspect upstream error status before attempting stream pass-through/conversion
			if (!providerResponse.ok) {
				try {
					await processProviderResponse(provider, providerResponse);
				} catch (error) {
					const status = error instanceof ProviderError ? error.status : 502;
					return createErrorResponse(status, error.message, 'provider_error', { provider });
				}
			}

			// Handle SSE streaming responses
			if (isStreaming) {
				if (!needsConversion || !providerResponse.body) {
					return addCorsHeaders(providerResponse, { 'Cache-Control': 'no-cache' });
				}

				const transformedStream = providerResponse.body.pipeThrough(
					createStreamTransformer(nativeFormat, format, model)
				);

				return addCorsHeaders(
					new Response(transformedStream, {
						status: 200,
						headers: {
							'Content-Type': 'text/event-stream; charset=utf-8',
							'Cache-Control': 'no-cache',
						},
					})
				);
			}

			// Process non-streaming JSON response
			let providerData;
			try {
				providerData = await processProviderResponse(provider, providerResponse);
			} catch (error) {
				const status = error instanceof ProviderError ? error.status : 502;
				return createErrorResponse(status, error.message, 'provider_error', { provider });
			}

			// Convert response back to requested format when needed
			let finalResponse;
			try {
				finalResponse = needsConversion ? convertResponse(providerData, provider, format, model) : providerData;
			} catch (error) {
				return createErrorResponse(500, 'Response conversion error: ' + error.message, 'conversion_error');
			}

			return createJsonResponse(finalResponse, 200);
		} catch (error) {
			console.error('Gateway error:', error);
			return createErrorResponse(500, 'Internal gateway error: ' + error.message, 'gateway_error');
		}
	},
};
