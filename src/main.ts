import { Plugin, Notice } from 'obsidian';
import { MemoryBridgeSettings, DEFAULT_SETTINGS } from './settings';
import { MemoryBridgeSettingTab } from './ui/settings-tab';
import { LocalJsonStorage } from './storage/local-json';
import { VectorStorage } from './storage/interface';
import { ProviderFactory } from './providers/factory';
import { EmbeddingProvider } from './providers/interface';
import { FileHashCache } from './indexing/hash';
import { IndexingPipeline } from './indexing/pipeline';
import { VaultWatcher } from './indexing/watcher';
import { MemoryMCPServer } from './mcp/server';
import { MemoryGovernanceLayer, OperationMode } from './obsidian/governance';
import { VaultWriter } from './obsidian/writer';
import { WorkspaceCartographer } from './engine/cartographer';

export default class MemoryBridgePlugin extends Plugin {
  settings: MemoryBridgeSettings;
  storage: VectorStorage;
  embeddingProvider: EmbeddingProvider;
  hashCache: FileHashCache;
  pipeline: IndexingPipeline;
  watcher: VaultWatcher;
  mcpServer: MemoryMCPServer;
  governance: MemoryGovernanceLayer;
  vaultWriter: VaultWriter;
  cartographer: WorkspaceCartographer;

  onload() {
    void (async () => {
      console.debug('[Memory bridge] loading autonomous workspace cartography engine v2...');
      await this.loadSettings();

      // --- 1. Storage ---
      this.storage = new LocalJsonStorage(this);
      await this.storage.connect();

      // --- 2. Providers ---
      this.embeddingProvider = ProviderFactory.createEmbeddingProvider(this.settings);

      // --- 3. Hash Cache ---
      this.hashCache = new FileHashCache();

      // --- 4. Indexing Pipeline ---
      this.pipeline = new IndexingPipeline(
        this.app,
        this.embeddingProvider,
        this.storage,
        this.hashCache,
        this.settings.batchSize
      );

      // --- 5. Governance & Vault Writer ---
      this.governance = new MemoryGovernanceLayer({
        mode: this.settings.operationMode as OperationMode,
        confidenceThreshold: this.settings.confidenceThreshold,
        safeZones: this.settings.safeZones
      });
      this.vaultWriter = new VaultWriter(this.app, this.governance);

      // --- 6. MCP Server ---
      if (this.settings.mcpEnabled) {
        this.mcpServer = new MemoryMCPServer(this.storage, this.embeddingProvider, this.settings.mcpPort);
        try {
          await this.mcpServer.start();
        } catch (e) {
          new Notice(`Memory bridge: mcp server failed to start on port ${this.settings.mcpPort}. is the port in use?`);
          console.error('[Memory bridge] mcp start error:', e);
        }
      }

      // --- 7. Vault Watcher ---
      this.watcher = new VaultWatcher(this.app, this.pipeline, this.settings.debounceMs);
      this.watcher.start();

      // --- 8. Settings UI ---
      this.addSettingTab(new MemoryBridgeSettingTab(this.app, this));

      // --- 9. Commands ---
      this.addCommand({
        id: 'index-vault',
        name: 'Re-index entire vault',
        callback: () => {
          new Notice('Memory bridge: starting vault re-index...');
          this.pipeline.indexVault().then(() => {
            new Notice('Memory bridge: vault re-index complete!');
          }).catch(console.error);
        }
      });

      this.addCommand({
        id: 'force-reindex',
        name: 'Force re-embed entire vault (clears cache)',
        callback: () => {
          new Notice('Memory bridge: clearing cache and re-embedding all files...');
          this.hashCache = new FileHashCache();
          this.pipeline = new IndexingPipeline(
            this.app, this.embeddingProvider, this.storage,
            this.hashCache, this.settings.batchSize
          );
          this.pipeline.indexVault().then(() => {
            new Notice('Memory bridge: force re-embed complete!');
          }).catch(console.error);
        }
      });

      this.addCommand({
        id: 'search',
        name: 'Search memory',
        callback: () => {
          new Notice('Semantic search panel coming in next phase.');
        }
      });

      this.addRibbonIcon('brain', 'Memory bridge', () => {
        new Notice(`Memory bridge active. mcp: http://localhost:${this.settings.mcpPort}/sse`);
      });

      // --- 10. Background initial incremental sync (non-blocking) ---
      setTimeout(() => {
        void this.pipeline.indexVault().catch((err: unknown) =>
          console.error('[Memory bridge] background sync error:', err)
        );
      }, 5000); // 5s delay to let Obsidian fully load first

      // --- 11. Cartographer ---
      this.cartographer = new WorkspaceCartographer(this.app, this.settings, this.vaultWriter);

      console.debug('[Memory bridge] engine ready.');
    })();
  }

  /**
   * Public API for UI and MCP tools to trigger mapping.
   */
  async mapWorkspacePath(path: string): Promise<void> {
    await this.cartographer.mapPath(path);
  }

  /**
   * Removes a workspace mapping from settings and deletes the corresponding
   * Projects/{projectName} folder from the vault.
   */
  async removeWorkspacePath(path: string): Promise<void> {
    this.settings.workspacePaths = this.settings.workspacePaths.filter(p => p !== path);
    await this.saveSettings();

    const projectName = path.split(/[/\\]/).pop() ?? 'Project';
    const vaultFolderPath = `Projects/${projectName}`;
    await this.vaultWriter.deleteWorkspaceFolder(vaultFolderPath);
  }

  onunload() {
    this.watcher?.stop();
    void (async () => {
      await this.mcpServer?.stop();
      await this.storage?.disconnect();
    })();
    console.debug('[Memory Bridge] Engine unloaded cleanly.');
  }

  async loadSettings() {
    const data = await this.loadData();
    // Deep merge to avoid mutating DEFAULT_SETTINGS arrays
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
    this.settings.workspacePaths = data?.workspacePaths ? [...data.workspacePaths] : [...DEFAULT_SETTINGS.workspacePaths];
    this.settings.safeZones = data?.safeZones ? [...data.safeZones] : [...DEFAULT_SETTINGS.safeZones];
    this.settings.ignorePatterns = data?.ignorePatterns ? [...data.ignorePatterns] : [...DEFAULT_SETTINGS.ignorePatterns];
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}
