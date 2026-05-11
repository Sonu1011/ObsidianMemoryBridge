import { Plugin } from 'obsidian';
import { MemoryChunk, SearchResult, VectorStorage, MemoryScope } from './interface';

/**
 * LanceDB-backed vector storage.
 *
 * Uses a LAZY dynamic import so the plugin loads successfully even if
 * LanceDB's native bindings are unavailable in Obsidian's Electron renderer.
 * If init fails, the storage reports the error and falls back gracefully.
 */
interface LanceQuery {
  metricType(type: string): LanceQuery;
  limit(l: number): LanceQuery;
  where(filter: string): LanceQuery;
  execute(): Promise<Record<string, unknown>[]>;
}

interface LanceTable {
  delete(filter: string): Promise<void>;
  add(records: Record<string, unknown>[]): Promise<void>;
  search(vector: number[]): LanceQuery;
  where(filter: string): LanceQuery;
  execute(): Promise<Record<string, unknown>[]>;
}

interface LanceDB {
  tableNames(): Promise<string[]>;
  openTable(name: string): Promise<LanceTable>;
  createTable(name: string, records: Record<string, unknown>[]): Promise<LanceTable>;
}

export class LanceDBStorage implements VectorStorage {
  id = 'lancedb';
  name = 'LanceDB (Native Vector DB)';

  private plugin: Plugin;
  private dbPath: string;
  private db: LanceDB | null = null;
  private table: LanceTable | null = null;
  private available = false;

  constructor(plugin: Plugin) {
    this.plugin = plugin;
    const adapter = this.plugin.app.vault.adapter as { getBasePath?: () => string };
    const basePath = adapter.getBasePath?.() ?? '';
    this.dbPath = `${basePath}/${this.plugin.app.vault.configDir}/plugins/${this.plugin.manifest.id}/lancedb`;
  }

  async connect(): Promise<void> {
    try {
      // Dynamic import — if native bindings aren't available in Electron renderer,
      // this throws and we stay in unavailable mode (LocalJsonStorage will be used instead).
      const lancedb = await import('@lancedb/lancedb');
      this.db = await (lancedb as { connect: (p: string) => Promise<unknown> }).connect(this.dbPath) as LanceDB;

      const tableNames: string[] = await this.db.tableNames();
      if (tableNames.includes('memory_chunks')) {
        this.table = await this.db.openTable('memory_chunks');
      }

      this.available = true;
      console.debug('[Memory Bridge] LanceDB connected at:', this.dbPath);
    } catch (err) {
      this.available = false;
      console.warn('[Memory Bridge] LanceDB unavailable (native bindings may not be supported in this Electron version). Falling back to Local JSON KNN.', err);
    }
  }

  async disconnect(): Promise<void> {
    await Promise.resolve(); // Satisfy async requirement
    this.db = null;
    this.table = null;
  }

  async upsertChunks(chunks: MemoryChunk[]): Promise<void> {
    if (!this.available || !this.db) return;

    const records = chunks.map(c => ({
      id: c.id,
      vector: c.vector,
      filePath: c.filePath,
      content: c.content,
      hash: c.hash,
      isCodeBlock: c.isCodeBlock,
      language: c.language ?? '',
      scopeVault: c.scope.vault,
      scopeFolder: c.scope.folder ?? '',
      scopeProject: c.scope.project ?? '',
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));

    try {
      if (!this.table) {
        this.table = await this.db.createTable('memory_chunks', records);
      } else {
        const ids = chunks.map(c => `'${c.id}'`).join(', ');
        await this.table.delete(`id IN (${ids})`);
        await this.table.add(records);
      }
    } catch (err) {
      console.error('[LanceDB] upsertChunks error:', err);
    }
  }

  async deleteFile(filePath: string): Promise<void> {
    if (!this.available || !this.table) return;
    try {
      await this.table.delete(`filePath = '${filePath}'`);
    } catch (err) {
      console.error('[LanceDB] deleteFile error:', err);
    }
  }

  async search(queryVector: number[], scope?: Partial<MemoryScope>, limit = 5): Promise<SearchResult[]> {
    if (!this.available || !this.table) return [];

    try {
      const filters: string[] = [];
      if (scope?.vault)   filters.push(`scopeVault = '${scope.vault}'`);
      if (scope?.folder)  filters.push(`scopeFolder = '${scope.folder}'`);
      if (scope?.project) filters.push(`scopeProject = '${scope.project}'`);

      let q = this.table.search(queryVector).metricType('cosine').limit(limit);
      if (filters.length > 0) q = q.where(filters.join(' AND '));

      const rows = await q.execute();

      return rows.map((r: Record<string, unknown>) => ({
        chunk: {
          id: r['id'] as string,
          filePath: r['filePath'] as string,
          content: r['content'] as string,
          vector: (r['vector'] as number[]) ?? [],
          hash: r['hash'] as string,
          headingPath: [],
          linkedNotes: [],
          backlinkNotes: [],
          isCodeBlock: r['isCodeBlock'] as boolean,
          language: r['language'] as string,
          scope: {
            vault: r['scopeVault'] as string,
            folder: r['scopeFolder'] as string,
            project: r['scopeProject'] as string | null,
            tags: [],
          },
          createdAt: r['createdAt'] as number,
          updatedAt: r['updatedAt'] as number,
        } as unknown as MemoryChunk,
        score: r['_distance'] != null ? 1 - (r['_distance'] as number) : 0,
        retrievalSource: 'semantic' as const,
      }));
    } catch (err) {
      console.error('[LanceDB] search error:', err);
      return [];
    }
  }

  async getChunksByFile(filePath: string): Promise<MemoryChunk[]> {
    if (!this.available || !this.table) return [];

    try {
      const rows = await (this.table as unknown as LanceTable).where(`filePath = '${filePath}'`).execute();
      return rows.map((r: Record<string, unknown>) => ({
        id: r['id'] as string,
        filePath: r['filePath'] as string,
        content: r['content'] as string,
        vector: (r['vector'] as number[]) ?? [],
        hash: r['hash'] as string,
        headingPath: [],
        linkedNotes: [],
        backlinkNotes: [],
        isCodeBlock: r['isCodeBlock'] as boolean,
        language: r['language'] as string,
        scope: {
          vault: r['scopeVault'] as string,
          folder: r['scopeFolder'] as string,
          project: r['scopeProject'] as string | null,
          tags: [],
        },
        createdAt: r['createdAt'] as number,
        updatedAt: r['updatedAt'] as number,
      } as unknown as MemoryChunk));
    } catch (err) {
      console.error('[LanceDB] getChunksByFile error:', err);
      return [];
    }
  }

  /** Expose availability so the plugin can fall back to JSON KNN at runtime. */
  isAvailable(): boolean {
    return this.available;
  }
}
