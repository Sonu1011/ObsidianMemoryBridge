import { App, Notice } from 'obsidian';
import { VaultWriter } from '../obsidian/writer';
import { ProviderFactory } from '../providers/factory';
import { MemoryBridgeSettings } from '../settings';

type NodeFS = typeof import('fs');
type NodePath = typeof import('path');

/**
 * WorkspaceCartographer — scans an external project folder recursively
 * and generates a SINGLE comprehensive architecture note in the vault
 * under Projects/{name}/{name} Architecture.md.
 *
 * The note contains:
 *   • Full recursive directory tree
 *   • Project-level overview (goals, tech stack, patterns)
 *   • One section per immediate sub-directory with [[wikilinks]]
 *   • Cross-linking between all sections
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

  // ─────────────────────────────────────────────────────────────
  // Public API
  // ─────────────────────────────────────────────────────────────

  async mapPath(targetPath: string): Promise<void> {
    try {
      const fs   = (window as unknown as { require: (mod: string) => unknown }).require('fs')   as NodeFS;
      const path = (window as unknown as { require: (mod: string) => unknown }).require('path') as NodePath;

      if (!fs.existsSync(targetPath)) {
        throw new Error(`Path does not exist: ${targetPath}`);
      }

      const projectName = path.basename(targetPath);
      const ignoreList  = [...this.settings.ignorePatterns, this.app.vault.configDir];

      // ── Full recursive file list ────────────────────────────
      const allFiles = this.walkSync(targetPath, fs, path);

      // ── Indented tree for the AI ────────────────────────────
      const treeStr = this.buildTree(targetPath, fs, path, 0, { n: 0 }, 400);

      // ── Per-subdirectory breakdown ──────────────────────────
      const subDirs = fs.readdirSync(targetPath).filter(entry => {
        const full = path.join(targetPath, entry);
        try {
          return fs.statSync(full).isDirectory() &&
                 !ignoreList.some(p => full.includes(p)) &&
                 this.walkSync(full, fs, path).length > 0;
        } catch { return false; }
      });

      const subDirSections = subDirs.map(dir => {
        const dirPath  = path.join(targetPath, dir);
        const dirFiles = this.walkSync(dirPath, fs, path);
        const dirTree  = this.buildTree(dirPath, fs, path, 0, { n: 0 }, 80);
        return `### 📁 ${dir}/\n_Path: ${dirPath}_\n_Files: ${dirFiles.length}_\n\n\`\`\`\n${dirTree}\n\`\`\`\n`;
      }).join('\n');

      // ── Single unified prompt ───────────────────────────────
      const prompt = `You are a senior software architect. Analyze the following project and produce ONE comprehensive, well-linked Markdown architecture document.

Project: ${projectName}
Path: ${targetPath}
Total files: ${allFiles.length}
Sub-directories: ${subDirs.join(', ') || 'none'}

=== FULL DIRECTORY TREE ===
${treeStr}

=== SUB-DIRECTORY DETAILS ===
${subDirSections || 'No sub-directories.'}

Produce a SINGLE Markdown document with these sections:

## 1. Project Overview
Purpose, goals, and summary inferred from the structure.

## 2. Tech Stack
Languages, frameworks, tools detected from file extensions and names.

## 3. Architecture Overview
High-level design: layers, patterns, how components interact.
Use [[wikilinks]] to reference important files.

## 4. Directory Breakdown
For EACH sub-directory, write a subsection explaining what it contains and its role.
Link to key files inside using [[wikilinks]].
Make sure every sub-directory from the tree appears here.

## 5. Key Files
A table: | File | Purpose |
List the most important files across the whole project with [[wikilinks]].

## 6. Data & Control Flow
How data moves through the system (if inferable).

## 7. Recommended Next Steps
Concrete improvements: tests, docs, refactors.

Rules:
- Use [[filename]] wikilink syntax for every important file reference.
- Be thorough — cover every sub-directory.
- Keep headings clean and professional.`;

      const chatProvider = ProviderFactory.createChatProvider(this.settings);
      const response = await chatProvider.chat([
        { role: 'system', content: 'You are a technical architect specializing in code documentation.' },
        { role: 'user',   content: prompt },
      ]);

      const vaultPath = `Projects/${projectName}/${projectName} Architecture.md`;
      await this.vaultWriter.writeGeneratedNote(vaultPath, response, {
        source: 'Workspace Scan',
        sourceFiles: allFiles.map(f => path.basename(f)),
        confidence: 0.9,
        relationshipSources: ['Filesystem Scan', 'Recursive Tree Analysis'],
        reasoning: `Unified architecture map — ${allFiles.length} files, ${subDirs.length} sub-directories in ${targetPath}`,
      }, true);

      console.debug(`[Cartographer] Wrote unified note → ${vaultPath}`);
      new Notice(`✅ Mapped "${projectName}" → ${vaultPath}`);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      console.error('[Cartographer] Mapping failed:', error);
      new Notice(`Mapping failed: ${error.message}`);
    }
  }

  // ─────────────────────────────────────────────────────────────
  // Private helpers
  // ─────────────────────────────────────────────────────────────

  /** Recursively collects all file paths, respecting ignorePatterns. */
  private walkSync(dir: string, fs: NodeFS, path: NodePath, filelist: string[] = []): string[] {
    const ignoreList = [...this.settings.ignorePatterns, this.app.vault.configDir];
    let entries: string[];
    try { entries = fs.readdirSync(dir); } catch { return filelist; }

    for (const file of entries) {
      const full = path.join(dir, file);
      try {
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          if (!ignoreList.some(p => full.includes(p))) this.walkSync(full, fs, path, filelist);
        } else {
          filelist.push(full);
        }
      } catch { /* skip unreadable */ }
    }
    return filelist;
  }

  /** Builds an indented directory tree string (like `tree`). */
  private buildTree(
    dir: string,
    fs: NodeFS,
    path: NodePath,
    depth: number,
    counter: { n: number },
    maxEntries: number,
  ): string {
    if (counter.n >= maxEntries) return '';
    const ignoreList = [...this.settings.ignorePatterns, this.app.vault.configDir];
    const indent = '  '.repeat(depth);
    const lines: string[] = [];

    let entries: string[];
    try { entries = fs.readdirSync(dir).sort(); } catch { return ''; }

    for (const entry of entries) {
      if (counter.n >= maxEntries) { lines.push(`${indent}… (truncated)`); break; }
      const full = path.join(dir, entry);
      if (ignoreList.some(p => full.includes(p))) continue;
      try {
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          lines.push(`${indent}📁 ${entry}/`);
          counter.n++;
          const sub = this.buildTree(full, fs, path, depth + 1, counter, maxEntries);
          if (sub) lines.push(sub);
        } else {
          lines.push(`${indent}📄 ${entry}`);
          counter.n++;
        }
      } catch { /* skip */ }
    }
    return lines.join('\n');
  }
}
