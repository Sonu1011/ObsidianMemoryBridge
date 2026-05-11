import { requestUrl } from 'obsidian';
import { EmbeddingProvider, ChatProvider, Message } from './interface';

/**
 * Ollama provider — supports both chat and embeddings locally.
 * Works with any model served by Ollama (nomic-embed-text, qwen2.5-coder, etc.)
 */
export class OllamaProvider implements EmbeddingProvider, ChatProvider {
  id = 'ollama';
  name = 'Ollama (Local)';

  private baseUrl: string;
  private chatModel: string;
  private embeddingModel: string;

  constructor(baseUrl: string, chatModel: string, embeddingModel: string) {
    this.baseUrl = baseUrl.replace(new RegExp('/$'), '');
    this.chatModel = chatModel;
    this.embeddingModel = embeddingModel;
  }

  getMaxTokens(): number {
    return 4096;
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const results = await this.generateEmbeddingsBatch([text]);
    return results[0] ?? [];
  }

  async generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
    try {
      // Ollama 0.3.6+ uses /api/embed which accepts batched input natively
      const response = await requestUrl({
        url: `${this.baseUrl}/api/embed`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.embeddingModel, input: texts })
      });
      // Returns { embeddings: [[...], [...]] }
      return response.json.embeddings ?? [];
    } catch (err: unknown) {
      // Fallback to legacy /api/embeddings endpoint (Ollama < 0.3.6)
      if (err instanceof Error && (err as { status?: number }).status === 404) {
        return this.generateEmbeddingsBatchLegacy(texts);
      }
      console.error('[OllamaProvider] Embedding failed:', err);
      return texts.map(() => []);
    }
  }

  private async generateEmbeddingsBatchLegacy(texts: string[]): Promise<number[][]> {
    const results: number[][] = [];
    for (const text of texts) {
      try {
        const response = await requestUrl({
          url: `${this.baseUrl}/api/embeddings`,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: this.embeddingModel, prompt: text })
        });
        results.push(response.json.embedding ?? []);
      } catch (err) {
        console.error('[OllamaProvider] Legacy embedding failed:', err);
        results.push([]);
      }
    }
    return results;
  }

  async chat(messages: Message[]): Promise<string> {
    const response = await requestUrl({
      url: `${this.baseUrl}/api/chat`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.chatModel,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
        stream: false
      })
    });
    return response.json.message?.content ?? '';
  }

  async summarize(text: string): Promise<string> {
    return this.chat([
      { role: 'system', content: 'You are a concise technical summarizer. Summarize the following in 3-5 sentences, focusing on key concepts, relationships, and decisions.' },
      { role: 'user', content: text }
    ]);
  }
}
