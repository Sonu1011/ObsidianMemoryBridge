export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

// Embedding Provider Interface
export interface EmbeddingProvider {
  id: string; 
  name: string;
  
  generateEmbedding(text: string): Promise<number[]>;
  generateEmbeddingsBatch(texts: string[]): Promise<number[][]>;
  getMaxTokens(): number;
}

// Chat Provider Interface
export interface ChatProvider {
  id: string; 
  name: string;
  
  chat(messages: Message[]): Promise<string>;
  summarize(text: string): Promise<string>;
}
