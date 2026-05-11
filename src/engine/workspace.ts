import { ASTParser, ParsedModule } from './ast';
import { FileHashCache } from '../indexing/hash';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';

const statAsync = promisify(fs.stat);
const readdirAsync = promisify(fs.readdir);
const readFileAsync = promisify(fs.readFile);

export class WorkspaceIngestor {
  private hashCache: FileHashCache;
  private parsedModules: Map<string, ParsedModule> = new Map();

  constructor(hashCache: FileHashCache) {
    this.hashCache = hashCache;
  }

  /**
   * Scans a workspace directory asynchronously and incrementally parses ASTs.
   */
  async ingestWorkspace(workspacePath: string, ignorePatterns: string[] = ['node_modules', '.git', 'dist']) {
    console.debug(`[Engine] Starting workspace ingestion for: ${workspacePath}`);
    await this.scanDirectory(workspacePath, workspacePath, ignorePatterns);
    console.debug(`[Engine] Ingestion complete. Indexed ${this.parsedModules.size} modules.`);
  }

  private async scanDirectory(currentPath: string, rootPath: string, ignorePatterns: string[]) {
    try {
      const entries = await readdirAsync(currentPath);

      for (const entry of entries) {
        if (ignorePatterns.some(pattern => entry.includes(pattern))) continue;

        const fullPath = path.join(currentPath, entry);
        const stats = await statAsync(fullPath);

        if (stats.isDirectory()) {
          await this.scanDirectory(fullPath, rootPath, ignorePatterns);
        } else if (stats.isFile() && (fullPath.endsWith('.ts') || fullPath.endsWith('.js') || fullPath.endsWith('.tsx'))) {
          await this.processFile(fullPath);
        }
      }
    } catch (error) {
      console.error(`[Engine] Failed to scan directory ${currentPath}`, error);
    }
  }

  private async processFile(filePath: string) {
    try {
      const content = await readFileAsync(filePath, 'utf-8');
      
      // Incremental check
      if (!this.hashCache.isFileChanged(filePath, content)) {
        return; // Skip if unchanged
      }

      const parsed = ASTParser.parseFile(filePath, content);
      this.parsedModules.set(filePath, parsed);
      
      // Update cache
      this.hashCache.updateFileCache(filePath, content, []);
    } catch (error) {
      console.error(`[Engine] Failed to process file ${filePath}`, error);
    }
  }

  getModuleGraph(): ParsedModule[] {
    return Array.from(this.parsedModules.values());
  }
}
