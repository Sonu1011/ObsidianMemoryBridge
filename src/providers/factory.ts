import { MemoryBridgeSettings } from '../settings';
import { EmbeddingProvider, ChatProvider } from './interface';
import { OllamaProvider } from './ollama';
import { OpenAIChatProvider } from './openai-chat';
import { OpenAIEmbeddingProvider } from './openai-embedding';
import { AnthropicProvider } from './anthropic';
import { GeminiProvider } from './gemini';
import { AntigravityProvider } from './antigravity';

/**
 * ProviderFactory resolves the correct embedding and chat providers from settings.
 * This is the single place where provider IDs are mapped to concrete implementations.
 * Adding a new provider only requires adding a case here and a new adapter file.
 */
export class ProviderFactory {
  static createEmbeddingProvider(settings: MemoryBridgeSettings): EmbeddingProvider {
    switch (settings.embeddingProviderId) {
      case 'ollama':
        return new OllamaProvider(
          settings.ollamaBaseUrl,
          settings.chatModelName,
          settings.embeddingModelName
        );
      case 'openai':
      case 'openai-text-embedding-3':
      case 'openai-compatible': // LM Studio, OpenRouter etc.
        return new OpenAIEmbeddingProvider(settings.openaiApiKey, settings.embeddingModelName);
      case 'antigravity':
        return new AntigravityProvider({
          chatModel: settings.chatModelName,
          embeddingModel: settings.embeddingModelName,
          openrouterApiKey: settings.openrouterApiKey,
          geminiApiKey: settings.geminiApiKey,
          ollamaBaseUrl: settings.ollamaBaseUrl,
        });
      default:
        console.warn(`[ProviderFactory] Unknown embedding provider "${settings.embeddingProviderId}", falling back to Ollama.`);
        return new OllamaProvider(settings.ollamaBaseUrl, settings.chatModelName, settings.embeddingModelName);
    }
  }

  static createChatProvider(settings: MemoryBridgeSettings): ChatProvider {
    switch (settings.chatProviderId) {
      case 'ollama':
        return new OllamaProvider(
          settings.ollamaBaseUrl,
          settings.chatModelName,
          settings.embeddingModelName
        );
      case 'openai':
      case 'openai-compatible':
        return new OpenAIChatProvider('OpenAI', settings.openaiBaseUrl, settings.openaiApiKey, settings.chatModelName);
      case 'openrouter':
        return new OpenAIChatProvider('OpenRouter', 'https://openrouter.ai/api/v1', settings.openrouterApiKey, settings.chatModelName);
      case 'anthropic':
        return new AnthropicProvider(settings.anthropicApiKey, settings.chatModelName);
      case 'gemini':
        return new GeminiProvider(settings.geminiApiKey, settings.chatModelName);
      case 'antigravity':
        return new AntigravityProvider({
          chatModel: settings.chatModelName,
          embeddingModel: settings.embeddingModelName,
          openrouterApiKey: settings.openrouterApiKey,
          geminiApiKey: settings.geminiApiKey,
          ollamaBaseUrl: settings.ollamaBaseUrl,
        });
      default:
        console.warn(`[ProviderFactory] Unknown chat provider "${settings.chatProviderId}", falling back to Ollama.`);
        return new OllamaProvider(settings.ollamaBaseUrl, settings.chatModelName, settings.embeddingModelName);
    }
  }
}
