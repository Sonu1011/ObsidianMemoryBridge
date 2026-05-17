import { MemoryChunk, SearchResult, VectorStorage, MemoryScope } from './interface';
import { VectorMath } from '../utils/math';
import { Plugin } from 'obsidian';

interface StorageData {
  chunks: Record<string, MemoryChunk>;
}

export class LocalJsonStorage implements VectorStorage {
  id = 'local-json-knn';
  name = 'Local JSON (Exact KNN)';

  private plugin: Plugin;
  private data: StorageData = { chunks: {} };

  constructor(plugin: Plugin) {
    this.plugin = plugin;
  }

  async connect(): Promise<void> {
    try {
      const raw = await this.plugin.loadData();
      if (raw?.chunks) {
        this.data = raw;
        console.debug(`[Memory Bridge] Loaded ${Object.keys(this.data.chunks).length} chunks from Local JSON.`);
      }
    } catch {
      this.data = { chunks: {} };
    }
  }

  async disconnect(): Promise<void> {
    await this.persist();
  }

  async upsertChunks(chunks: MemoryChunk[]): Promise<void> {
    for (const chunk of chunks) {
      this.data.chunks[chunk.id] = chunk;
    }
    await this.persist();
  }

  async deleteFile(filePath: string): Promise<void> {
    for (const id of Object.keys(this.data.chunks)) {
      if (this.data.chunks[id].filePath === filePath) {
        delete this.data.chunks[id];
      }
    }
    await this.persist();
  }

  async search(queryVector: number[], scope?: Partial<MemoryScope>, limit = 5): Promise<SearchResult[]> {
    await Promise.resolve(); // Satisfy async requirement
    const all = Object.values(this.data.chunks);
    const candidates = scope ? this.filterByScope(all, scope) : all;

    return candidates
      .filter(c => c.vector && c.vector.length > 0)
      .map(c => ({
        chunk: c,
        score: VectorMath.cosineSimilarity(queryVector, c.vector),
        retrievalSource: 'semantic' as const
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  async getChunksByFile(filePath: string): Promise<MemoryChunk[]> {
    await Promise.resolve(); // Satisfy async requirement
    return Object.values(this.data.chunks).filter(c => 
      c.filePath === filePath || 
      c.filePath.endsWith('/' + filePath) || 
      c.filePath.endsWith('\\' + filePath)
    );
  }

  private filterByScope(this: void, chunks: MemoryChunk[], scope: Partial<MemoryScope>): MemoryChunk[] {
    return chunks.filter(c => {
      if (scope.vault   && c.scope.vault   !== scope.vault)   return false;
      if (scope.folder  && c.scope.folder  !== scope.folder)  return false;
      if (scope.project && c.scope.project !== scope.project) return false;
      return true;
    });
  }

  private async persist(): Promise<void> {
    await this.plugin.saveData(this.data);
  }
}
