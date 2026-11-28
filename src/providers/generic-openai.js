/**
 * Generic OpenAI-Compatible Provider Adapter (compatibility re-export)
 * Kept so existing direct imports continue to work seamlessly.
 */

export { makeRequest, processResponse, handleStream, resolveEndpoint } from './openai.js';
