import { requestUrl } from 'obsidian';
import { ChatProvider, Message } from './interface';

/**
 * Google Gemini provider — chat and summarize via the generateContent API.
 */
export class GeminiProvider implements ChatProvider {
  id = 'gemini';
  name = 'Google Gemini';

  private apiKey: string;
  private modelName: string;

  constructor(apiKey: string, modelName: string = 'gemini-1.5-flash') {
    this.apiKey = apiKey;
    this.modelName = modelName;
  }

  async chat(messages: Message[]): Promise<string> {
    // Gemini uses a different content format
    const contents = messages
      .filter(m => m.role !== 'system')
      .map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      }));

    const systemMsg = messages.find(m => m.role === 'system');

    const body: Record<string, unknown> = { contents };
    if (systemMsg) {
      body.systemInstruction = { parts: [{ text: systemMsg.content }] };
    }

    const response = await requestUrl({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${this.modelName}:generateContent?key=${this.apiKey}`,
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
}
