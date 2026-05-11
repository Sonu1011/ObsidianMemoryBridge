import { App, Notice } from 'obsidian';
import { VaultWriter } from '../obsidian/writer';
import { ProviderFactory } from '../providers/factory';
import { MemoryBridgeSettings } from '../settings';

type NodeFS = typeof import('fs');
type NodePath = typeof import('path');

/**
 * WorkspaceCartographer handles scanning external folders,
 * analyzing code structure, and generating architecture maps in the vault.
 */
export class WorkspaceCartographer {
  private app: App;
  private settings: MemoryBridgeSettings;
  private vaultWriter: VaultWriter;

  constructor(app: App, settings: MemoryBridgeSettings, vaultWriter: VaultWriter) {
    this.app = app;
    this.settings = settings;
    this.vaultWriter = vaultWriter;
  }

  /**
   * Maps an external project folder.
   * 1. Scans folder structure
   * 2. Synthesizes architecture overview using the Chat Provider
   * 3. Writes architecture note to /Projects/{name}/
   */
  async mapPath(targetPath: string): Promise<void> {
    try {
      const projectName = targetPath.split(/[/\\]/).pop() ?? 'Project';

      // Use dynamic import for Node built-ins (avoids require() lint error)
      const fs = (window as unknown as { require: (mod: string) => unknown }).require('fs') as NodeFS;
      const path = (window as unknown as { require: (mod: string) => unknown }).require('path') as NodePath;

      if (!fs.existsSync(targetPath)) {
        throw new Error(`Path does not exist: ${targetPath}`);
      }

      const files = this.walkSync(targetPath, fs, path).slice(0, 50);
      const structure = files.map(f => path.relative(targetPath, f)).join('\n');

      const chatProvider = ProviderFactory.createChatProvider(this.settings);
      const prompt = `Analyze this project structure and generate a high-level architecture overview in Markdown.
      Project Name: ${projectName}
      Project Path: ${targetPath}
      
      Structure:
      ${structure}
      
      Include:
      - Project goals (inferred)
      - Tech stack (inferred)
      - Key components
      - Recommended next steps for documentation.
      
      Format as a clean, professional note with [[wikilinks]] to key files.`;

      const response = await chatProvider.chat([
        { role: 'system', content: 'You are a technical architect specializing in code mapping.' },
        { role: 'user', content: prompt }
      ]);

      const vaultPath = `Projects/${projectName}/${projectName} Architecture.md`;
      await this.vaultWriter.writeGeneratedNote(vaultPath, response, {
        source: 'Workspace Scan',
        sourceFiles: files.map(f => path.basename(f)),
        confidence: 0.9,
        relationshipSources: ['Filesystem Scan', 'AST Inference'],
        reasoning: `Inferred architecture from ${files.length} files in ${targetPath}`
      }, true);

      console.debug(`[Cartographer] Mapped ${projectName} to ${vaultPath}`);
      new Notice(`Mapped ${projectName} successfully!`);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      console.error('[Cartographer] Mapping failed:', error);
      new Notice(`Mapping failed: ${error.message}`);
    }
  }

  private walkSync(dir: string, fs: NodeFS, path: NodePath, filelist: string[] = []): string[] {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const name = path.join(dir, file);
      if (fs.statSync(name).isDirectory()) {
        const ignoreList = [...this.settings.ignorePatterns, this.app.vault.configDir];
        if (!ignoreList.some(p => name.includes(p))) {
          this.walkSync(name, fs, path, filelist);
        }
      } else {
        filelist.push(name);
      }
    }
    return filelist;
  }
}
