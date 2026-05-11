import { App, TFile } from 'obsidian';
import { EmbeddingProvider } from '../providers/interface';
import { VectorStorage, MemoryChunk } from '../storage/interface';
import { SmartChunker } from './chunker';
import { FileHashCache } from './hash';

/**
 * IndexingPipeline is the core orchestrator.
 * File → Chunk → Embed → Store (incremental, batched, async).
 */
export class IndexingPipeline {
  private app: App;
  private embeddingProvider: EmbeddingProvider;
  private storage: VectorStorage;
  private chunker: SmartChunker;
  private hashCache: FileHashCache;
  private batchSize: number;

  constructor(
    app: App,
    embeddingProvider: EmbeddingProvider,
    storage: VectorStorage,
    hashCache: FileHashCache,
    batchSize: number = 50
  ) {
    this.app = app;
    this.embeddingProvider = embeddingProvider;
    this.storage = storage;
    this.chunker = new SmartChunker({ maxTokens: 512, overlapTokens: 64 });
    this.hashCache = hashCache;
    this.batchSize = batchSize;
  }

  /**
   * Index a single file. Called by VaultWatcher on modify/create.
   */
  async indexFile(file: TFile): Promise<void> {
    try {
      const content = await this.app.vault.cachedRead(file);

      // 1. Incremental check
      if (!this.hashCache.isFileChanged(file.path, content)) return;

      // 2. Derive memory scope + graph links from Obsidian's MetadataCache
      const scope = this.deriveScope(file);
      const linkedNotes = this.extractLinkedNotes(file);

      // 3. Chunk
      const rawChunks = this.chunker.chunkFile(file.path, content, scope);
      if (rawChunks.length === 0) return;

      // 4. Attach graph metadata to every chunk in this file
      const annotatedChunks = rawChunks.map(c => ({ ...c, linkedNotes, backlinkNotes: [] }));

      // 5. Diff — only embed chunks whose content has changed
      const chunkHashes = annotatedChunks.map(c => c.hash);
      const { toAddOrUpdate } = this.hashCache.getChunkDiff(file.path, chunkHashes);
      const changedChunks = annotatedChunks.filter(c => toAddOrUpdate.includes(c.hash));

      if (changedChunks.length === 0) {
        this.hashCache.updateFileCache(file.path, content, chunkHashes);
        return;
      }

      // 6. Batch embed changed chunks
      const embeddedChunks = await this.embedChunksInBatches(changedChunks);

      // 7. Upsert into storage
      await this.storage.upsertChunks(embeddedChunks);

      // 8. Update hash cache
      this.hashCache.updateFileCache(file.path, content, chunkHashes);

      console.debug(`[Indexer] ${file.basename}: ${embeddedChunks.length} chunks embedded.`);
    } catch (err) {
      console.error(`[Indexer] Failed to index ${file.path}:`, err);
    }
  }

  /**
   * Remove all chunks for a deleted file.
   */
  async removeFile(filePath: string): Promise<void> {
    await this.storage.deleteFile(filePath);
  }

  /**
   * Initial full vault scan on plugin load — skips unchanged files via hash cache.
   */
  async indexVault(): Promise<void> {
    const markdownFiles = this.app.vault.getMarkdownFiles();
    console.debug(`[Indexer] Starting vault scan: ${markdownFiles.length} files.`);
    for (const file of markdownFiles) {
      await this.indexFile(file);
    }
    console.debug('[Indexer] Vault scan complete.');
  }

  private async embedChunksInBatches(chunks: MemoryChunk[]): Promise<MemoryChunk[]> {
    const result: MemoryChunk[] = [];

    for (let i = 0; i < chunks.length; i += this.batchSize) {
      const batch = chunks.slice(i, i + this.batchSize);
      const texts = batch.map(c => c.content);
      const vectors = await this.embeddingProvider.generateEmbeddingsBatch(texts);
      for (let j = 0; j < batch.length; j++) {
        result.push({ ...batch[j], vector: vectors[j] ?? [] });
      }
    }
    return result;
  }

  private deriveScope(file: TFile): MemoryChunk['scope'] {
    const cache = this.app.metadataCache.getFileCache(file);
    const tags = (cache?.tags ?? []).map(t => t.tag.replace('#', ''));
    const folder = file.parent?.path ?? '/';

    const parts = folder.split('/').filter(Boolean);
    const projectIndex = parts.findIndex(p => p.toLowerCase() === 'projects');
    const project = projectIndex !== -1 ? (parts[projectIndex + 1] ?? null) : null;

    return { vault: this.app.vault.getName(), folder, project, tags };
  }

  /**
   * Extracts outgoing [[wikilinks]] from a file using Obsidian's MetadataCache.
   * These are stored on each chunk and used by GraphRetrieval for link-graph expansion.
   */
  private extractLinkedNotes(file: TFile): string[] {
    const cache = this.app.metadataCache.getFileCache(file);
    if (!cache?.links) return [];

    return cache.links.map(link => {
      // Resolve to actual file path using Obsidian's link resolver
      const resolved = this.app.metadataCache.getFirstLinkpathDest(link.link, file.path);
      return resolved ? resolved.path : link.link;
    });
  }
}
