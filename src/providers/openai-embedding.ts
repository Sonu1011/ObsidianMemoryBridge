import { requestUrl } from 'obsidian';
import { EmbeddingProvider } from './interface';

export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  id = 'openai-text-embedding-3';
  name = 'OpenAI (text-embedding-3-small)';
  private apiKey: string;
  private modelName: string;

  constructor(apiKey: string, modelName: string = 'text-embedding-3-small') {
    this.apiKey = apiKey;
    this.modelName = modelName;
  }

  getMaxTokens(): number {
    return 8191; // OpenAI limit for text-embedding-3
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const results = await this.generateEmbeddingsBatch([text]);
    if (results.length > 0) return results[0];
    return [];
  }

  async generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
    if (!this.apiKey) {
      console.warn('[Memory Bridge] Missing OpenAI API Key');
      return texts.map(() => []);
    }

    try {
      const response = await requestUrl({
        url: 'https://api.openai.com/v1/embeddings',
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          input: texts,
          model: this.modelName
        })
      });

      if (response.status !== 200) {
        throw new Error(`OpenAI API error: ${response.text}`);
      }

      const data = response.json;
      // Ensure we return them in the same order
      const embeddings = new Array(texts.length);
      for (const item of data.data) {
        embeddings[item.index] = item.embedding;
      }
      return embeddings;
    } catch (error) {
      console.error('[Memory Bridge] Embedding generation failed:', error);
      throw error;
    }
  }
}
