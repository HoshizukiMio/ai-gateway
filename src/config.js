/**
 * AI Gateway Configuration
 *
 * Single source of truth for all supported AI providers, formats, and default models.
 * Adding an OpenAI-compatible provider only requires adding an entry to PROVIDERS.
 */

export const PROVIDERS = {
	openai: {
		name: 'OpenAI',
		region: 'international',
		baseURL: 'https://api.openai.com',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'gpt-4o-mini',
		docsURL: 'https://platform.openai.com/docs',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			responses: '/v1/responses',
			embeddings: '/v1/embeddings',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	gemini: {
		name: 'Google Gemini',
		region: 'international',
		baseURL: 'https://generativelanguage.googleapis.com',
		authHeader: 'x-goog-api-key',
		authPrefix: '',
		nativeFormat: 'gemini',
		defaultModel: 'gemini-2.5-flash',
		docsURL: 'https://ai.google.dev/gemini-api/docs',
		endpoints: {
			generateContent: '/v1beta/models/{model}:generateContent',
			streamGenerateContent: '/v1beta/models/{model}:streamGenerateContent',
			embedContent: '/v1beta/models/{model}:embedContent',
			models: '/v1beta/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	claude: {
		name: 'Anthropic Claude',
		region: 'international',
		baseURL: 'https://api.anthropic.com',
		authHeader: 'x-api-key',
		authPrefix: '',
		nativeFormat: 'claude',
		defaultModel: 'claude-sonnet-4-20250514',
		docsURL: 'https://docs.anthropic.com',
		endpoints: {
			messages: '/v1/messages',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
			'anthropic-version': '2023-06-01',
		},
	},

	mistral: {
		name: 'Mistral AI',
		region: 'international',
		baseURL: 'https://api.mistral.ai',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'mistral-small-latest',
		docsURL: 'https://docs.mistral.ai',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			embeddings: '/v1/embeddings',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	cohere: {
		name: 'Cohere',
		region: 'international',
		baseURL: 'https://api.cohere.com/compatibility',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'command-a-03-2025',
		docsURL: 'https://docs.cohere.com',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	deepseek: {
		name: 'DeepSeek',
		region: 'china',
		baseURL: 'https://api.deepseek.com',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'deepseek-chat',
		docsURL: 'https://api-docs.deepseek.com',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	qwen: {
		name: '阿里云通义千问 (Qwen)',
		region: 'china',
		baseURL: 'https://dashscope.aliyuncs.com/compatible-mode',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'qwen-plus',
		docsURL: 'https://help.aliyun.com/zh/model-studio/',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			embeddings: '/v1/embeddings',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	glm: {
		name: '智谱AI (GLM)',
		region: 'china',
		baseURL: 'https://open.bigmodel.cn/api/paas',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'glm-4-flash',
		docsURL: 'https://open.bigmodel.cn/dev/api',
		endpoints: {
			chatCompletions: '/v4/chat/completions',
			embeddings: '/v4/embeddings',
			models: '/v4/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	ernie: {
		name: '百度文心一言 (ERNIE)',
		region: 'china',
		baseURL: 'https://qianfan.baidubce.com',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'ernie-4.5-turbo-128k',
		docsURL: 'https://cloud.baidu.com/doc/WENXINWORKSHOP/',
		endpoints: {
			chatCompletions: '/v2/chat/completions',
			embeddings: '/v2/embeddings',
			models: '/v2/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	groq: {
		name: 'Groq',
		region: 'international',
		baseURL: 'https://api.groq.com/openai',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'llama-3.3-70b-versatile',
		docsURL: 'https://console.groq.com/docs',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	perplexity: {
		name: 'Perplexity AI',
		region: 'international',
		baseURL: 'https://api.perplexity.ai',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'sonar',
		docsURL: 'https://docs.perplexity.ai',
		endpoints: {
			chatCompletions: '/chat/completions',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	openrouter: {
		name: 'OpenRouter',
		region: 'international',
		baseURL: 'https://openrouter.ai/api',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'openai/gpt-4o-mini',
		docsURL: 'https://openrouter.ai/docs',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	xai: {
		name: 'xAI (Grok)',
		region: 'international',
		baseURL: 'https://api.x.ai',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'grok-3-mini',
		docsURL: 'https://docs.x.ai',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	moonshot: {
		name: '月之暗面 (Kimi / Moonshot)',
		region: 'china',
		baseURL: 'https://api.moonshot.cn',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'moonshot-v1-8k',
		docsURL: 'https://platform.moonshot.cn/docs',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	siliconflow: {
		name: '硅基流动 (SiliconFlow)',
		region: 'china',
		baseURL: 'https://api.siliconflow.cn',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'Qwen/Qwen2.5-7B-Instruct',
		docsURL: 'https://docs.siliconflow.cn',
		endpoints: {
			chatCompletions: '/v1/chat/completions',
			embeddings: '/v1/embeddings',
			models: '/v1/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},

	volcengine: {
		name: '火山方舟 (豆包 / Doubao)',
		region: 'china',
		baseURL: 'https://ark.cn-beijing.volces.com/api',
		authHeader: 'Authorization',
		authPrefix: 'Bearer ',
		nativeFormat: 'openai',
		defaultModel: 'doubao-1-5-pro-32k-250115',
		docsURL: 'https://www.volcengine.com/docs/82379',
		endpoints: {
			chatCompletions: '/v3/chat/completions',
			embeddings: '/v3/embeddings',
			models: '/v3/models',
		},
		requiredHeaders: {
			'Content-Type': 'application/json',
		},
	},
};

export const FORMATS = {
	openai: 'openai',
	gemini: 'gemini',
	claude: 'claude',
};

export const DEFAULT_MODELS = Object.fromEntries(
	Object.entries(PROVIDERS).map(([key, cfg]) => [key, cfg.defaultModel])
);

/**
 * Get provider configuration by name.
 * @param {string} providerName
 * @returns {Object|null}
 */
export function getProvider(providerName) {
	if (!providerName) return null;
	return PROVIDERS[providerName.toLowerCase()] || null;
}

/**
 * Get a provider's native API format.
 * @param {string} providerName
 * @returns {string|null}
 */
export function getProviderNativeFormat(providerName) {
	return getProvider(providerName)?.nativeFormat || null;
}

/**
 * Check if a format is supported.
 * @param {string} format
 * @returns {boolean}
 */
export function isValidFormat(format) {
	if (!format) return false;
	return Object.prototype.hasOwnProperty.call(FORMATS, format.toLowerCase());
}

/**
 * Check if a provider is supported.
 * @param {string} provider
 * @returns {boolean}
 */
export function isValidProvider(provider) {
	if (!provider) return false;
	return Object.prototype.hasOwnProperty.call(PROVIDERS, provider.toLowerCase());
}

/**
 * Get all supported provider keys.
 * @returns {string[]}
 */
export function getAllProviders() {
	return Object.keys(PROVIDERS);
}

/**
 * Get all supported format keys.
 * @returns {string[]}
 */
export function getAllFormats() {
	return Object.keys(FORMATS);
}

/**
 * Determine the HTTP method for a configured endpoint.
 * @param {string} endpointName
 * @param {string} endpointPath
 * @returns {'GET'|'POST'}
 */
export function getEndpointMethod(endpointName, endpointPath = '') {
	if (endpointName === 'models' || /\/models(\/[^/:]+)?$/.test(endpointPath)) {
		return 'GET';
	}
	return 'POST';
}
