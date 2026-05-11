import { requestUrl } from 'obsidian';
import { EmbeddingProvider, ChatProvider, Message } from './interface';

/**
 * Antigravity provider — first-class provider that treats Antigravity
 * as a native memory consumer and intelligence layer.
 *
 * Antigravity exposes an OpenAI-compatible API, so chat/embeddings are
 * standard — but we also add Antigravity-specific context injection hooks.
 */
export class AntigravityProvider implements ChatProvider, EmbeddingProvider {
  id = 'antigravity';
  name = 'Antigravity';

  private baseUrl: string;
  private chatModel: string;
  private embeddingModel: string;

  constructor(baseUrl: string, chatModel: string, embeddingModel: string = 'nomic-embed-text') {
    this.baseUrl = baseUrl.replace(new RegExp('/$'), '');
    this.chatModel = chatModel;
    this.embeddingModel = embeddingModel;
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
    try {
      const response = await requestUrl({
        url: `${this.baseUrl}/v1/embeddings`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.embeddingModel, input: texts })
      });
      const data = response.json;
      const embeddings = new Array(texts.length).fill([]);
      for (const item of data.data ?? []) {
        embeddings[item.index] = item.embedding;
      }
      return embeddings;
    } catch (err) {
      console.error('[AntigravityProvider] Embedding failed:', err);
      return texts.map(() => []);
    }
  }

  // --- ChatProvider ---

  async chat(messages: Message[]): Promise<string> {
    const response = await requestUrl({
      url: `${this.baseUrl}/v1/chat/completions`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.chatModel, messages })
    });
    return response.json.choices?.[0]?.message?.content ?? '';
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
