export interface MemoryBridgeSettings {
  // Provider configurations
  chatProviderId: string;
  embeddingProviderId: string;
  chatModelName: string;
  embeddingModelName: string;

  // Provider-specific endpoints
  ollamaBaseUrl: string;
  antigravityBaseUrl: string;
  openaiBaseUrl: string;  // Allows OpenAI-compatible endpoints (LM Studio, OpenRouter)

  // Storage Configurations
  storageBackendId: string;

  // API Keys
  openaiApiKey: string;
  anthropicApiKey: string;
  geminiApiKey: string;
  openrouterApiKey: string;

  // MCP Server
  mcpPort: number;
  mcpEnabled: boolean;

  // Governance
  operationMode: 'read-only' | 'suggest-only' | 'assisted-update' | 'fully-autonomous';
  confidenceThreshold: number;
  safeZones: string[];

  // Workspace Indexing
  workspacePaths: string[]; // External codebase paths to ingest
  ignorePatterns: string[];

  // Performance
  debounceMs: number;
  batchSize: number;
}

export const DEFAULT_SETTINGS: MemoryBridgeSettings = {
  chatProviderId: 'openrouter',
  embeddingProviderId: 'ollama',
  chatModelName: 'anthropic/claude-3.5-haiku',
  embeddingModelName: 'nomic-embed-text',

  ollamaBaseUrl: 'http://localhost:11434',
  antigravityBaseUrl: 'http://localhost:3100',
  openaiBaseUrl: 'https://api.openai.com/v1',

  storageBackendId: 'local-json-knn',

  openaiApiKey: '',
  anthropicApiKey: '',
  geminiApiKey: '',
  openrouterApiKey: '',

  mcpPort: 3000,
  mcpEnabled: true,

  operationMode: 'suggest-only',
  confidenceThreshold: 0.75,
  safeZones: ['AI Generated/Workspace Maps', 'AI Generated/Architecture Maps', 'AI Generated/Session Memory', 'Projects'],

  workspacePaths: [],
  ignorePatterns: ['node_modules', '.git', 'dist'],

  debounceMs: 3000,
  batchSize: 50
};
