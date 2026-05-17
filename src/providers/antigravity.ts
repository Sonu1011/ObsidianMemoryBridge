import { requestUrl } from 'obsidian';
import { EmbeddingProvider, ChatProvider, Message } from './interface';

/**
 * Antigravity provider — routes through the same cloud APIs that the
 * Antigravity desktop app uses (OpenRouter for chat, Ollama for embeddings).
 *
 * When the user selects "Antigravity" as a provider, the plugin uses
 * their existing API keys to access the full catalogue of models that
 * Antigravity offers (Gemini, Claude, GPT, Llama, etc.) via OpenRouter.
 */
export class AntigravityProvider implements ChatProvider, EmbeddingProvider {
  id = 'antigravity';
  name = 'Antigravity';

  private chatModel: string;
  private embeddingModel: string;

  // API keys & endpoints for routing
  private openrouterApiKey: string;
  private geminiApiKey: string;
  private ollamaBaseUrl: string;

  constructor(opts: {
    chatModel: string;
    embeddingModel?: string;
    openrouterApiKey?: string;
    geminiApiKey?: string;
    ollamaBaseUrl?: string;
  }) {
    this.chatModel = opts.chatModel;
    this.embeddingModel = opts.embeddingModel ?? 'nomic-embed-text';
    this.openrouterApiKey = opts.openrouterApiKey ?? '';
    this.geminiApiKey = opts.geminiApiKey ?? '';
    this.ollamaBaseUrl = (opts.ollamaBaseUrl ?? 'http://localhost:11434').replace(/\/$/, '');
  }

  getMaxTokens(): number {
    return 8192;
  }

  // --- EmbeddingProvider ---

  async generateEmbedding(text: string): Promise<number[]> {
    const results = await this.generateEmbeddingsBatch([text]);
    return results[0] ?? [];
  }

  async generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
    // Embeddings route through Ollama (local) since cloud embedding APIs
    // are either expensive or unsupported on OpenRouter.
    try {
      const response = await requestUrl({
        url: `${this.ollamaBaseUrl}/api/embed`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.embeddingModel, input: texts })
      });
      const data = response.json;
      return data.embeddings ?? texts.map(() => []);
    } catch (err) {
      console.error('[AntigravityProvider] Embedding via Ollama failed:', err);
      return texts.map(() => []);
    }
  }

  // --- ChatProvider ---

  async chat(messages: Message[]): Promise<string> {
    // Route through OpenRouter (preferred — supports all Antigravity models)
    if (this.openrouterApiKey) {
      return this.chatViaOpenRouter(messages);
    }
    // Fallback: try Gemini native API
    if (this.geminiApiKey) {
      return this.chatViaGemini(messages);
    }
    throw new Error(
      '[AntigravityProvider] No API key configured. ' +
      'Please add an OpenRouter or Gemini API key in Memory Bridge settings.'
    );
  }

  private async chatViaOpenRouter(messages: Message[]): Promise<string> {
    const response = await requestUrl({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.openrouterApiKey}`,
      },
      body: JSON.stringify({ model: this.chatModel, messages })
    });
    return response.json.choices?.[0]?.message?.content ?? '';
  }

  private async chatViaGemini(messages: Message[]): Promise<string> {
    // Convert OpenAI-style messages to Gemini format
    const contents = messages
      .filter(m => m.role !== 'system')
      .map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      }));

    const systemInstruction = messages.find(m => m.role === 'system');

    const body: Record<string, unknown> = { contents };
    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: systemInstruction.content }] };
    }

    const model = this.chatModel.startsWith('gemini-') ? this.chatModel : 'gemini-2.0-flash';
    const response = await requestUrl({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${this.geminiApiKey}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return response.json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  async summarize(text: string): Promise<string> {
    return this.chat([
      { role: 'system', content: 'You are a concise technical summarizer. Summarize the following in 3-5 sentences, focusing on key concepts, relationships, and decisions.' },
      { role: 'user', content: text }
    ]);
  }

  /**
   * Antigravity-specific: injects memory context into a prompt before sending.
   * This creates a memory-augmented prompt for the AI.
   */
  async chatWithMemoryContext(query: string, memoryContext: string): Promise<string> {
    return this.chat([
      {
        role: 'system',
        content: `You are an intelligent coding and research assistant. Use the following memory context retrieved from the user's knowledge graph to inform your response.\n\n--- MEMORY CONTEXT ---\n${memoryContext}\n--- END CONTEXT ---`
      },
      { role: 'user', content: query }
    ]);
  }
}
