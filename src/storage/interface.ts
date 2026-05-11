export interface MemoryScope {
  vault: string;
  folder?: string;
  project?: string;
  session?: string;
}

export interface MemoryChunk {
  id: string;               // Unique ID
  filePath: string;         // Source file path
  content: string;          // The actual text chunk
  vector: number[];         // The embedding
  hash: string;             // Hash of the text content for diffing

  // Structural Metadata
  headingPath: string[];    // e.g., ["Tech Stack", "Backend", "Database"]
  isCodeBlock: boolean;
  language?: string;        // e.g., "typescript"

  // Graph Metadata — populated by IndexingPipeline via MetadataCache
  linkedNotes: string[];    // [[wikilinks]] this note points TO
  backlinkNotes: string[];  // notes that link TO this note (populated at query time)

  // Scoping Metadata
  scope: {
    vault: string;
    folder: string;
    project: string | null;
    tags: string[];
  };

  // Temporal Data
  createdAt: number;
  updatedAt: number;
}

export interface SearchResult {
  chunk: MemoryChunk;
  score: number;
  /** How this result was retrieved */
  retrievalSource: 'semantic' | 'graph-link' | 'graph-backlink';
}

export interface VectorStorage {
  id: string;
  name: string;
  
  // Initialization
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  
  // Write Operations
  upsertChunks(chunks: MemoryChunk[]): Promise<void>;
  deleteFile(filePath: string): Promise<void>;
  
  // Read Operations
  search(queryVector: number[], scope?: Partial<MemoryScope>, limit?: number): Promise<SearchResult[]>;
  /** Return all chunks belonging to a specific file path (for graph expansion). */
  getChunksByFile(filePath: string): Promise<MemoryChunk[]>;
}
