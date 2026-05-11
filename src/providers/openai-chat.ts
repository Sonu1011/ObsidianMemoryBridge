import { requestUrl } from 'obsidian';
import { ChatProvider, Message } from './interface';

/**
 * OpenAI-compatible provider — works with OpenAI, LM Studio, OpenRouter, and
 * any other API that follows the OpenAI REST format.
 */
export class OpenAIChatProvider implements ChatProvider {
  id = 'openai-chat';
  name: string;

  private baseUrl: string;
  private apiKey: string;
  private modelName: string;

  constructor(name: string, baseUrl: string, apiKey: string, modelName: string) {
    this.name = name;
    this.baseUrl = baseUrl.replace(new RegExp('/$'), '');
    this.apiKey = apiKey;
    this.modelName = modelName;
  }

  async chat(messages: Message[]): Promise<string> {
    const response = await requestUrl({
      url: `${this.baseUrl}/chat/completions`,
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ model: this.modelName, messages })
    });
    return response.json.choices?.[0]?.message?.content ?? '';
  }

  async summarize(text: string): Promise<string> {
    return this.chat([
      { role: 'system', content: 'You are a concise technical summarizer. Summarize the following in 3-5 sentences, focusing on key concepts, relationships, and decisions.' },
      { role: 'user', content: text }
    ]);
  }
}
