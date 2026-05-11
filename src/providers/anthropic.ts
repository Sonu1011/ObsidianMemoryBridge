import { requestUrl } from 'obsidian';
import { ChatProvider, Message } from './interface';

/**
 * Anthropic Claude provider — chat and summarize via the Messages API.
 * Compatible with claude-3-5-sonnet, claude-3-opus, etc.
 */
export class AnthropicProvider implements ChatProvider {
  id = 'anthropic';
  name = 'Anthropic (Claude)';

  private apiKey: string;
  private modelName: string;

  constructor(apiKey: string, modelName: string = 'claude-3-5-sonnet-20241022') {
    this.apiKey = apiKey;
    this.modelName = modelName;
  }

  async chat(messages: Message[]): Promise<string> {
    // Anthropic's API requires system message to be a top-level field
    const systemMsg = messages.find(m => m.role === 'system');
    const userMessages = messages.filter(m => m.role !== 'system');

    const body: Record<string, unknown> = {
      model: this.modelName,
      max_tokens: 4096,
      messages: userMessages.map(m => ({ role: m.role, content: m.content }))
    };
    if (systemMsg) body.system = systemMsg.content;

    const response = await requestUrl({
      url: 'https://api.anthropic.com/v1/messages',
      method: 'POST',
      headers: {
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    return response.json.content?.[0]?.text ?? '';
  }

  async summarize(text: string): Promise<string> {
    return this.chat([
      { role: 'system', content: 'You are a concise technical summarizer. Summarize the following in 3-5 sentences, focusing on key concepts, relationships, and decisions.' },
      { role: 'user', content: text }
    ]);
  }
}
