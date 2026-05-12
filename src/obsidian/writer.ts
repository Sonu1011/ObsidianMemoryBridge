import { App, TFile, TFolder, TAbstractFile } from 'obsidian';
import { MemoryGovernanceLayer, GeneratedMetadata } from './governance';

export class VaultWriter {
  private app: App;
  private governance: MemoryGovernanceLayer;

  constructor(app: App, governance: MemoryGovernanceLayer) {
    this.app = app;
    this.governance = governance;
  }

  /**
   * Attempts to write an AI-synthesized note to the vault, governed by safety rules.
   */
  async writeGeneratedNote(
    targetPath: string, 
    content: string, 
    metadata: GeneratedMetadata,
    force: boolean = false
  ): Promise<boolean> {
    
    // 1. Governance Check
    if (!force && !this.governance.canWrite(targetPath, metadata.confidence)) {
      console.warn(`[VaultWriter] Governance blocked write to ${targetPath}. (Confidence: ${metadata.confidence}, Mode requires higher confidence or path is outside safe zones)`);
      return false;
    }

    // 2. Format Content
    const frontmatter = this.governance.generateFrontmatter(metadata);
    const finalContent = frontmatter + '\n' + content;

    // 3. Ensure Directory Exists
    const dirMatch = targetPath.match(/(.*)[/\\]/);
    if (dirMatch) {
      const dirPath = dirMatch[1];
      const folders = dirPath.split(/[/\\]/);
      let currentPath = '';
      
      for (const folder of folders) {
        currentPath = currentPath === '' ? folder : `${currentPath}/${folder}`;
        const folderExists = await this.app.vault.adapter.exists(currentPath);
        if (!folderExists) {
          try {
            await this.app.vault.createFolder(currentPath);
          } catch (e) {
            console.error(`Failed to create folder ${currentPath}`, e);
          }
        }
      }
    }

    // 4. Write to Vault
    const exists = await this.app.vault.adapter.exists(targetPath);
    if (exists) {
      const file = this.app.vault.getAbstractFileByPath(targetPath);
      if (file instanceof TFile) {
        await this.app.vault.modify(file, finalContent);
      }
    } else {
      await this.app.vault.create(targetPath, finalContent);
    }

    return true;
  }

  /**
   * Deletes all notes inside a vault folder and then removes the folder itself.
   * Used when a workspace mapping is removed from settings.
   */
  async deleteWorkspaceFolder(folderPath: string): Promise<void> {
    const folder = this.app.vault.getAbstractFileByPath(folderPath);
    if (!folder || !(folder instanceof TFolder)) {
      console.debug(`[VaultWriter] No vault folder found at "${folderPath}" — skipping cleanup.`);
      return;
    }
    await this.deleteFolderRecursive(folder);
  }

  /** Recursively delete all children, then the folder node itself. */
  private async deleteFolderRecursive(folder: TFolder): Promise<void> {
    // Copy children array so we iterate over a stable snapshot
    const children: TAbstractFile[] = [...folder.children];
    for (const child of children) {
      if (child instanceof TFolder) {
        await this.deleteFolderRecursive(child);
      } else if (child instanceof TFile) {
        await this.app.vault.delete(child);
      }
    }
    await this.app.vault.delete(folder);
  }
}
