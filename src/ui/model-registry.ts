/**
 * model-registry.ts
 *
 * Fully dynamic model discovery — no hardcoded model names.
 * Each provider has a fetcher that hits its own API and returns the live list.
 * On failure, an empty list + error message is returned so the UI can fall back
 * to the "Enter custom model…" text input.
 */

export interface FetchResult {
  models: string[];
  fromApi: boolean;
  error?: string; // human-readable error shown in the settings UI
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// IDs that indicate the model is NOT a chat-completion model (OpenAI list)
const OPENAI_EXCLUDE = /whisper|tts|dall-e|embedding|babbage|davinci|curie|ada-|realtime|transcribe|search/;

// ─────────────────────────────────────────────────────────────────────────────
// Ollama  (/api/tags on local server)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchOllamaModels(baseUrl: string): Promise<FetchResult> {
  try {
    const resp = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json() as { models: { name: string }[] };
    return { models: data.models.map(m => m.name), fromApi: true };
  } catch (e) {
    return {
      models: [],
      fromApi: false,
      error: `Ollama unreachable at ${baseUrl} — is it running? (${errMsg(e)})`,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// OpenRouter  (https://openrouter.ai/api/v1/models)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchOpenRouterModels(apiKey: string): Promise<FetchResult> {
  if (!apiKey) {
    return { models: [], fromApi: false, error: 'Enter your OpenRouter API key above to load models.' };
  }
  try {
    const resp = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json() as { data: { id: string; name: string }[] };
    const models = data.data.map(m => m.id).sort();
    return { models, fromApi: true };
  } catch (e) {
    return { models: [], fromApi: false, error: `OpenRouter fetch failed: ${errMsg(e)}` };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// OpenAI  (https://api.openai.com/v1/models)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchOpenAIModels(apiKey: string, baseUrl: string): Promise<FetchResult> {
  if (!apiKey) {
    return { models: [], fromApi: false, error: 'Enter your OpenAI API key above to load models.' };
  }
  try {
    const resp = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json() as { data: { id: string }[] };
    const models = data.data
      .map(m => m.id)
      .filter(id => !OPENAI_EXCLUDE.test(id))
      .sort();
    return { models, fromApi: true };
  } catch (e) {
    return { models: [], fromApi: false, error: `OpenAI fetch failed: ${errMsg(e)}` };
  }
}

export async function fetchOpenAIEmbeddingModels(apiKey: string, baseUrl: string): Promise<FetchResult> {
  if (!apiKey) {
    return { models: [], fromApi: false, error: 'Enter your OpenAI API key above to load models.' };
  }
  try {
    const resp = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json() as { data: { id: string }[] };
    const models = data.data
      .map(m => m.id)
      .filter(id => id.includes('embedding'))
      .sort();
    return { models, fromApi: true };
  } catch (e) {
    return { models: [], fromApi: false, error: `OpenAI fetch failed: ${errMsg(e)}` };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// OpenAI-compatible endpoint (LM Studio, Jan, etc.)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchOpenAICompatibleModels(baseUrl: string, apiKey: string): Promise<FetchResult> {
  try {
    const headers: Record<string, string> = {};
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    const resp = await fetch(`${baseUrl}/models`, {
      headers,
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json() as { data: { id: string }[] };
    return { models: data.data.map(m => m.id).sort(), fromApi: true };
  } catch (e) {
    return {
      models: [],
      fromApi: false,
      error: `OpenAI-compatible endpoint unreachable at ${baseUrl} — is your local server running? (${errMsg(e)})`,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Anthropic  (https://api.anthropic.com/v1/models)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchAnthropicModels(apiKey: string): Promise<FetchResult> {
  if (!apiKey) {
    return { models: [], fromApi: false, error: 'Enter your Anthropic API key above to load models.' };
  }
  try {
    const resp = await fetch('https://api.anthropic.com/v1/models', {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json() as { data: { id: string }[] };
    return { models: data.data.map(m => m.id), fromApi: true };
  } catch (e) {
    return { models: [], fromApi: false, error: `Anthropic fetch failed: ${errMsg(e)}` };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Google Gemini  (generativelanguage.googleapis.com/v1beta/models)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchGeminiModels(apiKey: string): Promise<FetchResult> {
  if (!apiKey) {
    return { models: [], fromApi: false, error: 'Enter your Gemini API key above to load models.' };
  }
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}&pageSize=200`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json() as {
      models: { name: string; supportedGenerationMethods?: string[] }[];
    };
    const models = data.models
      .filter(m => m.supportedGenerationMethods?.includes('generateContent'))
      .map(m => m.name.replace('models/', ''))
      .sort();
    return { models, fromApi: true };
  } catch (e) {
    return { models: [], fromApi: false, error: `Gemini fetch failed: ${errMsg(e)}` };
  }
}

export async function fetchGeminiEmbeddingModels(apiKey: string): Promise<FetchResult> {
  if (!apiKey) {
    return { models: [], fromApi: false, error: 'Enter your Gemini API key above to load models.' };
  }
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}&pageSize=200`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json() as {
      models: { name: string; supportedGenerationMethods?: string[] }[];
    };
    const models = data.models
      .filter(m => m.supportedGenerationMethods?.includes('embedContent'))
      .map(m => m.name.replace('models/', ''))
      .sort();
    return { models, fromApi: true };
  } catch (e) {
    return { models: [], fromApi: false, error: `Gemini fetch failed: ${errMsg(e)}` };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Antigravity  (curated model list — same models the Antigravity app supports)
// Routes through OpenRouter, so fetches live list when API key is available.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Curated list of popular models available through Antigravity.
 * Used as a fallback when the OpenRouter API is unreachable or no key is set.
 */
const ANTIGRAVITY_CURATED_MODELS = [
  'anthropic/claude-sonnet-4',
  'anthropic/claude-3.5-haiku',
  'google/gemini-2.5-flash-preview',
  'google/gemini-2.5-pro-preview',
  'google/gemini-2.0-flash-001',
  'openai/gpt-4.1',
  'openai/gpt-4.1-mini',
  'openai/gpt-4.1-nano',
  'openai/o4-mini',
  'deepseek/deepseek-r1',
  'deepseek/deepseek-chat-v3-0324',
  'meta-llama/llama-4-maverick',
  'meta-llama/llama-4-scout',
  'qwen/qwen3-235b-a22b',
];

export async function fetchAntigravityModels(openrouterApiKey?: string): Promise<FetchResult> {
  // If user has an OpenRouter API key, fetch the full live catalogue
  if (openrouterApiKey) {
    try {
      const resp = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${openrouterApiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json() as { data: { id: string; name: string }[] };
      const models = data.data.map(m => m.id).sort();
      return { models, fromApi: true };
    } catch (e) {
      // Fall through to curated list
      console.warn('[ModelRegistry] OpenRouter fetch failed for Antigravity, using curated list:', errMsg(e));
    }
  }

  // Return the curated static list (always works, no network needed)
  return {
    models: ANTIGRAVITY_CURATED_MODELS,
    fromApi: false,
  };
}

