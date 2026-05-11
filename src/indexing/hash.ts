import * as crypto from 'crypto';

export class HashService {
  /**
   * Generates a SHA-256 hash for a given string.
   */
  static generateHash(content: string): string {
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  /**
   * Generates a chunk ID based on file path and its content hash.
   */
  static generateChunkId(filePath: string, chunkContent: string): string {
    const contentHash = this.generateHash(chunkContent);
    return crypto.createHash('sha256')
                 .update(`${filePath}:${contentHash}`)
                 .digest('hex');
  }
}

export interface FileCacheEntry {
  fileHash: string;
  chunkHashes: string[]; // List of chunk hashes associated with this file
}

export class FileHashCache {
  private cache: Map<string, FileCacheEntry> = new Map();

  constructor() {
    // In the future, this could be loaded from disk or the metadata DB
  }

  /**
   * Checks if a file has changed by comparing its new hash to the cached hash.
   */
  isFileChanged(filePath: string, fileContent: string): boolean {
    const newHash = HashService.generateHash(fileContent);
    const cached = this.cache.get(filePath);
    return !cached || cached.fileHash !== newHash;
  }

  /**
   * Updates the cache for a given file.
   */
  updateFileCache(filePath: string, fileContent: string, chunkHashes: string[]): void {
    const fileHash = HashService.generateHash(fileContent);
    this.cache.set(filePath, { fileHash, chunkHashes });
  }

  /**
   * Gets the diff of chunks (which ones are new/changed, which to delete).
   * For MVP, if a file changes, we might re-chunk the whole file, but we only 
   * need to re-embed chunks whose content hash has changed.
   */
  getChunkDiff(filePath: string, newChunkHashes: string[]) {
    const cached = this.cache.get(filePath);
    const oldHashes = new Set(cached?.chunkHashes || []);
    const newHashesSet = new Set(newChunkHashes);

    const toAddOrUpdate = newChunkHashes.filter(h => !oldHashes.has(h));
    const toDelete = (cached?.chunkHashes || []).filter(h => !newHashesSet.has(h));

    return { toAddOrUpdate, toDelete };
  }
}
