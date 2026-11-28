/**
 * UI Generator for AI Gateway
 * Generates a responsive HTML dashboard with search/filter, cURL generator, and live Playground.
 */

import { getEndpointMethod } from './config.js';
import { escapeHtml } from './utils.js';

function generateEndpointItem(key, name, path, provider, method, isRecommended = false) {
	const safeKey = escapeHtml(key);
	const safeName = escapeHtml(name);
	const safePath = escapeHtml(path);
	const endpointId = `${safeKey}-${safeName}`;
	const recommendedClass = isRecommended ? 'recommended' : '';
	const recommendedTag = isRecommended ? '<span class="endpoint-tag">Recommended</span>' : '';
	const methodClass = method === 'GET' ? 'method-get' : 'method-post';
	const format = isRecommended ? 'openai' : provider.nativeFormat;

	return `
      <div class="endpoint-item ${recommendedClass}">
        <div class="endpoint-header">
            <span class="endpoint-method ${methodClass}">${method}</span>
            <code class="endpoint-path">${safePath}</code>
            ${recommendedTag}
            <div class="endpoint-actions">
                <button class="action-btn" onclick="copyToClipboard('${safePath}')" title="Copy path">
                    <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                </button>
                <button class="action-btn" onclick="toggleCurl('${safeKey}', '${safeName}', '${safePath}', '${escapeHtml(provider.authHeader)}', '${escapeHtml(provider.authPrefix)}', '${escapeHtml(format)}', '${method}', '${escapeHtml(provider.defaultModel)}')" title="Generate cURL">
                    <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>
                </button>
            </div>
        </div>
        <div id="curl-${endpointId}" class="curl-section" style="display: none;">
            <pre><code class="language-bash" id="curl-code-${endpointId}"></code></pre>
            <button class="copy-curl-btn" onclick="copyCurl('${safeKey}', '${safeName}')">Copy Command</button>
        </div>
      </div>`;
}

function generateProviderCard(key, provider) {
	const safeKey = escapeHtml(key);
	const safeName = escapeHtml(provider.name);
	const safeBaseUrl = escapeHtml(provider.baseURL);
	const safeFormat = escapeHtml(provider.nativeFormat);
	const safeModel = escapeHtml(provider.defaultModel);
	const regionLabel = provider.region === 'china' ? 'China' : 'Global';
	const isNativeOpenAI = provider.nativeFormat === 'openai';

	const openaiPath = `/openai/${key}/v1/chat/completions`;
	const openaiEndpointHtml = generateEndpointItem(key, 'openai-chat', openaiPath, provider, 'POST', true);

	const nativeEndpointsHtml = Object.entries(provider.endpoints)
		.map(([name, path]) => {
			if (isNativeOpenAI && path === '/v1/chat/completions') return '';
			const method = getEndpointMethod(name, path);
			const fullPath = `/${provider.nativeFormat}/${key}${path}`;
			return generateEndpointItem(key, name, fullPath, provider, method, false);
		})
		.join('');

	return `
      <div class="provider-card" data-key="${safeKey}" data-name="${safeName.toLowerCase()}" data-region="${escapeHtml(provider.region)}" data-format="${safeFormat}" data-model="${safeModel.toLowerCase()}">
        <div class="provider-header">
          <div>
            <h2>${safeName}</h2>
            <div class="badge-row">
              <span class="provider-badge">${safeKey}</span>
              <span class="region-badge">${regionLabel}</span>
            </div>
          </div>
          <button class="test-btn" onclick="openPlaygroundFor('${safeKey}')">Playground</button>
        </div>
        <div class="provider-info">
          <div class="info-row">
            <span class="label">Base URL:</span>
            <code class="value">${safeBaseUrl}</code>
          </div>
          <div class="info-row">
            <span class="label">Native Format:</span>
            <code class="value">${safeFormat}</code>
          </div>
          <div class="info-row">
            <span class="label">Default Model:</span>
            <code class="value">${safeModel}</code>
          </div>
        </div>
        <div class="endpoints-section">
          <h3>OpenAI Compatible (Recommended)</h3>
          <div class="endpoints-list">
            ${openaiEndpointHtml}
          </div>
          ${
				nativeEndpointsHtml.trim()
					? `
          <h3>Native / Other Endpoints</h3>
          <div class="endpoints-list">
            ${nativeEndpointsHtml}
          </div>
          `
					: ''
			}
        </div>
      </div>
    `;
}

function generatePage(providerListHtml, providers) {
	const providerCount = Object.keys(providers).length;
	const providerOptionsHtml = Object.entries(providers)
		.map(([key, cfg]) => `<option value="${escapeHtml(key)}">${escapeHtml(cfg.name)} (${escapeHtml(key)})</option>`)
		.join('');

	const clientProviderMeta = JSON.stringify(
		Object.fromEntries(
			Object.entries(providers).map(([key, cfg]) => [
				key,
				{
					name: cfg.name,
					defaultModel: cfg.defaultModel,
					nativeFormat: cfg.nativeFormat,
					authHeader: cfg.authHeader,
					authPrefix: cfg.authPrefix,
				},
			])
		)
	).replace(/</g, '\\u003c');

	return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AI Gateway Service v2.0</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg-color: #0f172a;
      --card-bg: rgba(30, 41, 59, 0.72);
      --text-primary: #f8fafc;
      --text-secondary: #94a3b8;
      --accent: #38bdf8;
      --accent-hover: #0ea5e9;
      --border: rgba(51, 65, 85, 0.55);
      --code-bg: rgba(2, 6, 23, 0.55);
      --glass-border: 1px solid rgba(255, 255, 255, 0.1);
      --glass-shadow: 0 4px 30px rgba(0, 0, 0, 0.15);
      --success: #10b981;
      --info: #60a5fa;
      --danger: #f87171;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: 'Inter', sans-serif;
      background-color: var(--bg-color);
      background-image:
        radial-gradient(at 0% 0%, rgba(56, 189, 248, 0.15) 0px, transparent 50%),
        radial-gradient(at 100% 0%, rgba(139, 92, 246, 0.15) 0px, transparent 50%),
        radial-gradient(at 100% 100%, rgba(236, 72, 153, 0.12) 0px, transparent 50%),
        radial-gradient(at 0% 100%, rgba(16, 185, 129, 0.12) 0px, transparent 50%);
      background-attachment: fixed;
      color: var(--text-primary);
      line-height: 1.6;
      padding: 2rem;
      min-height: 100vh;
    }

    .container { max-width: 1240px; margin: 0 auto; }

    header {
      text-align: center;
      margin-bottom: 2.5rem;
      padding: 2rem 0 2.5rem;
      position: relative;
    }

    header::after {
      content: '';
      position: absolute;
      bottom: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 100px;
      height: 4px;
      background: linear-gradient(90deg, #38bdf8, #818cf8);
      border-radius: 2px;
    }

    h1 {
      font-size: 3.2rem;
      font-weight: 800;
      background: linear-gradient(to right, #38bdf8, #818cf8, #c084fc);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      margin-bottom: 0.75rem;
      letter-spacing: -0.02em;
    }

    .subtitle { color: var(--text-secondary); font-size: 1.15rem; font-weight: 300; margin-bottom: 1.25rem; }

    .header-meta {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: center;
    }

    .stat-pill {
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid rgba(56, 189, 248, 0.25);
      color: var(--accent);
      padding: 0.35rem 0.9rem;
      border-radius: 9999px;
      font-size: 0.85rem;
      font-weight: 500;
      text-decoration: none;
    }

    .playground-toggle-btn {
      background: linear-gradient(135deg, #38bdf8, #818cf8);
      color: #0f172a;
      border: none;
      padding: 0.45rem 1.1rem;
      border-radius: 9999px;
      font-size: 0.85rem;
      font-weight: 700;
      cursor: pointer;
      transition: transform 0.15s ease, opacity 0.15s ease;
    }

    .playground-toggle-btn:hover { transform: translateY(-1px); opacity: 0.92; }

    .playground-panel {
      display: none;
      background: var(--card-bg);
      backdrop-filter: blur(12px);
      border: 1px solid rgba(56, 189, 248, 0.3);
      border-radius: 1.25rem;
      padding: 1.5rem;
      margin-bottom: 2rem;
      box-shadow: var(--glass-shadow);
    }

    .playground-panel.open { display: block; }

    .playground-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1rem;
    }

    .playground-notice { font-size: 0.8rem; color: var(--text-secondary); }

    .pg-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 1rem;
      margin-bottom: 1rem;
    }

    .pg-field label {
      display: block;
      font-size: 0.8rem;
      color: var(--text-secondary);
      margin-bottom: 0.35rem;
      font-weight: 500;
    }

    .pg-field input, .pg-field select, .pg-field textarea {
      width: 100%;
      background: var(--code-bg);
      border: 1px solid var(--border);
      color: var(--text-primary);
      border-radius: 0.6rem;
      padding: 0.55rem 0.75rem;
      font-family: inherit;
      font-size: 0.9rem;
    }

    .pg-field textarea { min-height: 74px; resize: vertical; }

    .pg-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      margin-top: 0.75rem;
      flex-wrap: wrap;
    }

    .pg-checkbox { display: flex; align-items: center; gap: 0.5rem; font-size: 0.88rem; color: var(--text-secondary); }

    .pg-send-btn {
      background: var(--success);
      color: #052e16;
      border: none;
      padding: 0.55rem 1.25rem;
      border-radius: 0.6rem;
      font-weight: 700;
      cursor: pointer;
    }

    .pg-send-btn:disabled { opacity: 0.6; cursor: wait; }

    .pg-output {
      margin-top: 1rem;
      background: #020617;
      border: 1px solid var(--border);
      border-radius: 0.75rem;
      padding: 1rem;
      display: none;
    }

    .pg-output-meta { font-size: 0.8rem; color: var(--text-secondary); margin-bottom: 0.5rem; font-family: 'JetBrains Mono', monospace; }
    .pg-output pre { white-space: pre-wrap; word-break: break-word; font-family: 'JetBrains Mono', monospace; font-size: 0.84rem; color: #e2e8f0; max-height: 320px; overflow-y: auto; }

    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      margin-bottom: 2rem;
      flex-wrap: wrap;
    }

    .search-input {
      flex: 1;
      min-width: 240px;
      background: var(--card-bg);
      border: var(--glass-border);
      color: var(--text-primary);
      padding: 0.7rem 1rem;
      border-radius: 0.75rem;
      font-size: 0.95rem;
      outline: none;
    }

    .search-input:focus { border-color: var(--accent); }

    .filter-pills { display: flex; gap: 0.5rem; flex-wrap: wrap; }

    .filter-btn {
      background: var(--card-bg);
      border: var(--glass-border);
      color: var(--text-secondary);
      padding: 0.45rem 0.9rem;
      border-radius: 9999px;
      font-size: 0.82rem;
      cursor: pointer;
      transition: all 0.2s;
    }

    .filter-btn.active, .filter-btn:hover {
      background: rgba(56, 189, 248, 0.18);
      color: var(--accent);
      border-color: rgba(56, 189, 248, 0.35);
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
      gap: 1.75rem;
    }

    .provider-card {
      background-color: var(--card-bg);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: var(--glass-border);
      border-radius: 1.25rem;
      padding: 1.75rem;
      transition: all 0.25s ease;
      box-shadow: var(--glass-shadow);
      position: relative;
      overflow: hidden;
    }

    .provider-card:hover {
      transform: translateY(-4px);
      box-shadow: 0 20px 40px -5px rgba(0, 0, 0, 0.25);
      border-color: rgba(56, 189, 248, 0.35);
    }

    .provider-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.75rem;
      margin-bottom: 1.25rem;
      padding-bottom: 1rem;
      border-bottom: 1px solid var(--border);
    }

    .provider-header h2 { font-size: 1.35rem; color: var(--text-primary); font-weight: 700; margin-bottom: 0.4rem; }
    .badge-row { display: flex; gap: 0.4rem; flex-wrap: wrap; }

    .provider-badge, .region-badge {
      padding: 0.2rem 0.65rem;
      border-radius: 9999px;
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .provider-badge { background: rgba(56, 189, 248, 0.15); color: var(--accent); border: 1px solid rgba(56, 189, 248, 0.2); }
    .region-badge { background: rgba(148, 163, 184, 0.15); color: var(--text-secondary); border: 1px solid rgba(148, 163, 184, 0.2); }

    .test-btn {
      background: rgba(56, 189, 248, 0.14);
      color: var(--accent);
      border: 1px solid rgba(56, 189, 248, 0.28);
      padding: 0.35rem 0.75rem;
      border-radius: 0.5rem;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }

    .test-btn:hover { background: var(--accent); color: #0f172a; }

    .info-row {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      margin-bottom: 0.65rem;
      font-size: 0.88rem;
      align-items: center;
    }

    .label { color: var(--text-secondary); font-weight: 500; white-space: nowrap; }

    code {
      font-family: 'JetBrains Mono', monospace;
      background-color: var(--code-bg);
      padding: 0.25rem 0.55rem;
      border-radius: 0.45rem;
      font-size: 0.8rem;
      color: #e2e8f0;
      border: 1px solid rgba(255, 255, 255, 0.05);
      overflow-x: auto;
      max-width: 100%;
    }

    .endpoints-section { margin-top: 1.25rem; }

    .endpoints-section h3 {
      font-size: 0.78rem;
      color: var(--text-secondary);
      margin-bottom: 0.75rem;
      margin-top: 1.1rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-weight: 600;
    }

    .endpoint-item {
      background-color: var(--code-bg);
      border-radius: 0.65rem;
      margin-bottom: 0.6rem;
      border: 1px solid transparent;
      transition: all 0.2s;
      overflow: hidden;
    }

    .endpoint-item.recommended { border-color: rgba(16, 185, 129, 0.3); background-color: rgba(16, 185, 129, 0.05); }
    .endpoint-item:hover { border-color: var(--border); background-color: rgba(2, 6, 23, 0.85); }

    .endpoint-header { display: flex; align-items: center; padding: 0.65rem 0.85rem; gap: 0.5rem; }

    .endpoint-method { font-weight: 800; font-size: 0.72rem; min-width: 38px; font-family: 'JetBrains Mono', monospace; }
    .method-post { color: var(--success); }
    .method-get { color: var(--info); }

    .endpoint-path { flex-grow: 1; background: none; padding: 0; color: var(--text-primary); border: none; white-space: nowrap; overflow-x: auto; }

    .endpoint-tag {
      font-size: 0.62rem;
      background: rgba(16, 185, 129, 0.2);
      color: var(--success);
      padding: 0.15rem 0.45rem;
      border-radius: 4px;
      font-weight: 600;
      text-transform: uppercase;
    }

    .endpoint-actions { display: flex; gap: 0.35rem; }

    .action-btn {
      background: rgba(255, 255, 255, 0.05);
      border: none;
      color: var(--text-secondary);
      cursor: pointer;
      padding: 0.35rem;
      border-radius: 0.35rem;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .action-btn:hover { color: var(--accent); background-color: rgba(56, 189, 248, 0.15); }

    .curl-section { background-color: #000; padding: 0.9rem; border-top: 1px solid var(--border); }
    .curl-section pre { white-space: pre-wrap; word-break: break-all; font-family: 'JetBrains Mono', monospace; font-size: 0.78rem; color: #a5b4fc; margin-bottom: 0.5rem; }

    .copy-curl-btn {
      background-color: var(--accent);
      color: #0f172a;
      border: none;
      padding: 0.3rem 0.75rem;
      border-radius: 0.3rem;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      display: block;
      margin-left: auto;
    }

    footer { text-align: center; margin-top: 4rem; color: var(--text-secondary); font-size: 0.9rem; padding-bottom: 2rem; }

    .toast {
      position: fixed;
      bottom: 28px;
      right: 28px;
      background-color: var(--success);
      color: #052e16;
      padding: 10px 20px;
      border-radius: 8px;
      opacity: 0;
      transform: translateY(20px);
      transition: all 0.25s ease;
      pointer-events: none;
      z-index: 100;
      font-weight: 600;
    }
    .toast.show { opacity: 1; transform: translateY(0); }

    @media (max-width: 640px) {
      body { padding: 1rem; }
      h1 { font-size: 2.3rem; }
      .grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>AI Gateway</h1>
      <p class="subtitle">Unified Multi-Provider &amp; Multi-Format AI Proxy with Cross-Format SSE Streaming</p>
      <div class="header-meta">
        <span class="stat-pill">${providerCount} Providers</span>
        <span class="stat-pill">3 Protocols (OpenAI / Claude / Gemini)</span>
        <a class="stat-pill" href="/health" target="_blank">/health</a>
        <a class="stat-pill" href="/api/providers" target="_blank">/api/providers</a>
        <button class="playground-toggle-btn" onclick="togglePlayground()">Live Playground</button>
      </div>
    </header>

    <section id="playgroundPanel" class="playground-panel">
      <div class="playground-header">
        <h2>Interactive Playground</h2>
        <span class="playground-notice">API keys stay in browser memory only and are sent directly to your selected provider via this gateway.</span>
      </div>
      <div class="pg-grid">
        <div class="pg-field">
          <label for="pgFormat">Request Format</label>
          <select id="pgFormat">
            <option value="openai">OpenAI (/openai/...)</option>
            <option value="claude">Claude (/claude/...)</option>
            <option value="gemini">Gemini (/gemini/...)</option>
          </select>
        </div>
        <div class="pg-field">
          <label for="pgProvider">Target Provider</label>
          <select id="pgProvider" onchange="onPlaygroundProviderChange()">
            ${providerOptionsHtml}
          </select>
        </div>
        <div class="pg-field">
          <label for="pgModel">Model</label>
          <input id="pgModel" type="text" placeholder="Model ID">
        </div>
        <div class="pg-field">
          <label for="pgApiKey">API Key</label>
          <input id="pgApiKey" type="password" placeholder="sk-... / AIza... / key">
        </div>
      </div>
      <div class="pg-grid">
        <div class="pg-field">
          <label for="pgSystem">System Prompt (Optional)</label>
          <textarea id="pgSystem" placeholder="You are a helpful assistant."></textarea>
        </div>
        <div class="pg-field">
          <label for="pgMessage">User Message</label>
          <textarea id="pgMessage">Hello! Introduce yourself in one sentence.</textarea>
        </div>
      </div>
      <div class="pg-actions">
        <label class="pg-checkbox">
          <input id="pgStream" type="checkbox" checked>
          Enable SSE Streaming
        </label>
        <button id="pgSendBtn" class="pg-send-btn" onclick="sendPlaygroundRequest()">Send Request</button>
      </div>
      <div id="pgOutput" class="pg-output">
        <div id="pgMeta" class="pg-output-meta"></div>
        <pre id="pgResult"></pre>
      </div>
    </section>

    <div class="toolbar">
      <input id="searchInput" class="search-input" type="search" placeholder="Search provider, key, model, or URL..." oninput="filterCards()">
      <div class="filter-pills">
        <button class="filter-btn active" onclick="setFilter('all', this)">All (${providerCount})</button>
        <button class="filter-btn" onclick="setFilter('international', this)">Global</button>
        <button class="filter-btn" onclick="setFilter('china', this)">China</button>
        <button class="filter-btn" onclick="setFilter('openai', this)">OpenAI Format</button>
        <button class="filter-btn" onclick="setFilter('claude', this)">Claude Format</button>
        <button class="filter-btn" onclick="setFilter('gemini', this)">Gemini Format</button>
      </div>
    </div>

    <div id="providerGrid" class="grid">
      ${providerListHtml}
    </div>

    <footer>
      <p>Powered by Cloudflare Workers &bull; AI Gateway v2.0</p>
    </footer>
  </div>

  <div id="toast" class="toast">Copied to clipboard!</div>

  <script>
    const PROVIDER_META = ${clientProviderMeta};
    let activeFilter = 'all';

    function copyToClipboard(text) {
      navigator.clipboard.writeText(text).then(() => showToast('Copied to clipboard!'));
    }

    function showToast(message) {
      const toast = document.getElementById('toast');
      toast.textContent = message;
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 2000);
    }

    function setFilter(filter, btn) {
      activeFilter = filter;
      document.querySelectorAll('.filter-btn').forEach(el => el.classList.remove('active'));
      if (btn) btn.classList.add('active');
      filterCards();
    }

    function filterCards() {
      const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
      document.querySelectorAll('.provider-card').forEach(card => {
        const key = card.dataset.key || '';
        const name = card.dataset.name || '';
        const region = card.dataset.region || '';
        const format = card.dataset.format || '';
        const model = card.dataset.model || '';
        const matchesFilter =
          activeFilter === 'all' ||
          region === activeFilter ||
          format === activeFilter;
        const matchesQuery = !q || key.includes(q) || name.includes(q) || model.includes(q) || card.textContent.toLowerCase().includes(q);
        card.style.display = matchesFilter && matchesQuery ? '' : 'none';
      });
    }

    function toggleCurl(providerKey, endpointName, path, authHeader, authPrefix, format, method, defaultModel) {
      const section = document.getElementById('curl-' + providerKey + '-' + endpointName);
      const codeBlock = document.getElementById('curl-code-' + providerKey + '-' + endpointName);

      if (section.style.display === 'none') {
        const resolvedPath = path.replace('{model}', defaultModel || 'gemini-2.5-flash');
        const url = window.location.origin + resolvedPath;
        const prefix = authPrefix || '';

        if (method === 'GET') {
          codeBlock.textContent = 'curl -X GET "' + url + '" \\\n  -H "' + authHeader + ': ' + prefix + 'YOUR_API_KEY"';
        } else {
          let body = '';
          if (format === 'openai') {
            body = JSON.stringify({ model: defaultModel, messages: [{ role: 'user', content: 'Hello!' }] }, null, 2);
          } else if (format === 'gemini') {
            body = JSON.stringify({ contents: [{ parts: [{ text: 'Hello!' }] }] }, null, 2);
          } else if (format === 'claude') {
            body = JSON.stringify({ model: defaultModel, max_tokens: 1024, messages: [{ role: 'user', content: 'Hello!' }] }, null, 2);
          }
          const extraHeader = format === 'claude' ? ' \\\n  -H "anthropic-version: 2023-06-01"' : '';
          codeBlock.textContent =
            'curl -X POST "' + url + '" \\\n' +
            '  -H "Content-Type: application/json" \\\n' +
            '  -H "' + authHeader + ': ' + prefix + 'YOUR_API_KEY"' + extraHeader + ' \\\n' +
            "  -d '" + body + "'";
        }
        section.style.display = 'block';
      } else {
        section.style.display = 'none';
      }
    }

    function copyCurl(providerKey, endpointName) {
      const text = document.getElementById('curl-code-' + providerKey + '-' + endpointName).textContent;
      navigator.clipboard.writeText(text).then(() => showToast('cURL command copied!'));
    }

    function togglePlayground(forceOpen) {
      const panel = document.getElementById('playgroundPanel');
      if (typeof forceOpen === 'boolean') {
        panel.classList.toggle('open', forceOpen);
      } else {
        panel.classList.toggle('open');
      }
      if (panel.classList.contains('open') && !document.getElementById('pgModel').value) {
        onPlaygroundProviderChange();
      }
    }

    function onPlaygroundProviderChange() {
      const providerKey = document.getElementById('pgProvider').value;
      const meta = PROVIDER_META[providerKey];
      if (meta) {
        document.getElementById('pgModel').value = meta.defaultModel;
      }
    }

    function openPlaygroundFor(providerKey) {
      document.getElementById('pgProvider').value = providerKey;
      onPlaygroundProviderChange();
      togglePlayground(true);
      document.getElementById('playgroundPanel').scrollIntoView({ behavior: 'smooth' });
    }

    async function sendPlaygroundRequest() {
      const format = document.getElementById('pgFormat').value;
      const provider = document.getElementById('pgProvider').value;
      const model = document.getElementById('pgModel').value.trim();
      const apiKey = document.getElementById('pgApiKey').value.trim();
      const systemPrompt = document.getElementById('pgSystem').value.trim();
      const userMessage = document.getElementById('pgMessage').value;
      const stream = document.getElementById('pgStream').checked;

      const output = document.getElementById('pgOutput');
      const metaEl = document.getElementById('pgMeta');
      const resultEl = document.getElementById('pgResult');
      const sendBtn = document.getElementById('pgSendBtn');

      if (!apiKey) {
        showToast('Please enter an API key');
        return;
      }

      let endpoint = '/v1/chat/completions';
      let payload;

      if (format === 'openai') {
        const messages = [];
        if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
        messages.push({ role: 'user', content: userMessage });
        payload = { model, messages, stream };
      } else if (format === 'claude') {
        endpoint = '/v1/messages';
        payload = { model, max_tokens: 1024, messages: [{ role: 'user', content: userMessage }], stream };
        if (systemPrompt) payload.system = systemPrompt;
      } else {
        const action = stream ? 'streamGenerateContent' : 'generateContent';
        endpoint = '/v1beta/models/' + encodeURIComponent(model || 'gemini-2.5-flash') + ':' + action;
        payload = { contents: [{ role: 'user', parts: [{ text: userMessage }] }] };
        if (systemPrompt) payload.systemInstruction = { parts: [{ text: systemPrompt }] };
      }

      const targetUrl = '/' + format + '/' + provider + endpoint;
      output.style.display = 'block';
      metaEl.textContent = 'Requesting ' + targetUrl + ' ...';
      resultEl.textContent = '';
      sendBtn.disabled = true;

      const start = performance.now();
      try {
        const res = await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + apiKey
          },
          body: JSON.stringify(payload)
        });

        const elapsed = Math.round(performance.now() - start);
        metaEl.textContent = 'HTTP ' + res.status + ' • ' + elapsed + ' ms • ' + targetUrl;

        if (!res.ok || !stream || !res.body) {
          const text = await res.text();
          try {
            resultEl.textContent = JSON.stringify(JSON.parse(text), null, 2);
          } catch {
            resultEl.textContent = text;
          }
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';
        let collected = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const chunks = sseBuffer.split(/\r?\n\r?\n/);
          sseBuffer = chunks.pop() || '';
          for (const frame of chunks) {
            for (const line of frame.split(/\r?\n/)) {
              if (!line.startsWith('data:')) continue;
              const raw = line.slice(5).trim();
              if (raw === '[DONE]') continue;
              try {
                const evt = JSON.parse(raw);
                const token =
                  evt.choices?.[0]?.delta?.content ??
                  evt.delta?.text ??
                  evt.candidates?.[0]?.content?.parts?.[0]?.text ??
                  '';
                if (token) {
                  collected += token;
                  resultEl.textContent = collected;
                }
              } catch {
                // ignore partial frame
              }
            }
          }
        }
        if (!collected) {
          resultEl.textContent = sseBuffer || '(Stream completed with empty text)';
        }
      } catch (err) {
        metaEl.textContent = 'Request Error';
        resultEl.textContent = err.message;
      } finally {
        sendBtn.disabled = false;
      }
    }
  </script>
</body>
</html>`;
}

export function generateUI(providers) {
	const providerListHtml = Object.entries(providers)
		.map(([key, provider]) => generateProviderCard(key, provider))
		.join('');

	return generatePage(providerListHtml, providers);
}
