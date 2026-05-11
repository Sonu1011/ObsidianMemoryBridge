import { App, TFile, TAbstractFile } from 'obsidian';
import { IndexingPipeline } from './pipeline';

/**
 * VaultWatcher subscribes to Obsidian file system events and routes them through
 * the IndexingPipeline. Uses debouncing to avoid triggering on every keystroke.
 */
export class VaultWatcher {
  private app: App;
  private pipeline: IndexingPipeline;
  private debounceMs: number;
  private pendingTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();

  constructor(app: App, pipeline: IndexingPipeline, debounceMs: number = 3000) {
    this.app = app;
    this.pipeline = pipeline;
    this.debounceMs = debounceMs;
  }

  start(): void {
    // File created
    this.app.vault.on('create', (file: TAbstractFile) => {
      if (file instanceof TFile && file.extension === 'md') {
        this.scheduleIndex(file);
      }
    });

    // File modified
    this.app.vault.on('modify', (file: TAbstractFile) => {
      if (file instanceof TFile && file.extension === 'md') {
        this.scheduleIndex(file);
      }
    });

    // File deleted
    this.app.vault.on('delete', (file: TAbstractFile) => {
      if (file instanceof TFile && file.extension === 'md') {
        this.cancelPending(file.path);
        void this.pipeline.removeFile(file.path);
      }
    });

    // File renamed
    this.app.vault.on('rename', (file: TAbstractFile, oldPath: string) => {
      if (file instanceof TFile && file.extension === 'md') {
        void this.pipeline.removeFile(oldPath);
        this.scheduleIndex(file);
      }
    });

    console.debug('[VaultWatcher] Watching vault for changes.');
  }

  stop(): void {
    // Cancel all pending debounced indexes
    for (const timer of this.pendingTimers.values()) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    console.debug('[VaultWatcher] Stopped.');
  }

  private scheduleIndex(file: TFile): void {
    // Cancel any existing timer for this file
    this.cancelPending(file.path);

    const timer = setTimeout(() => {
      this.pendingTimers.delete(file.path);
      this.pipeline.indexFile(file).catch(err => {
        console.error('[VaultWatcher] Error indexing file:', err);
      });
    }, this.debounceMs);

    this.pendingTimers.set(file.path, timer);
  }

  private cancelPending(filePath: string): void {
    const existing = this.pendingTimers.get(filePath);
    if (existing) {
      clearTimeout(existing);
      this.pendingTimers.delete(filePath);
    }
  }
}
