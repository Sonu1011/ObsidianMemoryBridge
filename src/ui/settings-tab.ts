import { App, PluginSettingTab, Setting, Notice } from 'obsidian';
import MemoryBridgePlugin from '../main';

type NodeFS = typeof import('fs');
type NodeOS = typeof import('os');
type NodePath = typeof import('path');

export class MemoryBridgeSettingTab extends PluginSettingTab {
  plugin: MemoryBridgePlugin;
  private tempPath: string = '';

  constructor(app: App, plugin: MemoryBridgePlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl).setName('Workspace intelligence engine').setHeading();

    // =========================================
    // PROVIDERS
    // =========================================
    new Setting(containerEl).setName('Providers').setHeading();

    new Setting(containerEl)
      .setName('Chat provider')
      .setDesc('Model used for reasoning and architecture synthesis')
      .addDropdown(dd => dd
        .addOption('ollama', 'Ollama (local)')
        .addOption('openrouter', 'Openrouter')
        .addOption('antigravity', 'Antigravity')
        .addOption('openai', 'Openai')
        .addOption('openai-compatible', 'Openai-compatible (lm studio)')
        .addOption('anthropic', 'Anthropic (claude)')
        .addOption('gemini', 'Gemini')
        .setValue(this.plugin.settings.chatProviderId)
        .onChange(async v => { this.plugin.settings.chatProviderId = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Chat model name')
      .setDesc('e.g. anthropic/claude-3.5-haiku, qwen2.5-coder:latest, gpt-4o')
      .addText(t => t
        .setValue(this.plugin.settings.chatModelName)
        .onChange(async v => { this.plugin.settings.chatModelName = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Embedding provider')
      .setDesc('Model used for memory vectors, must be separate from openrouter (no embedding API).')
      .addDropdown(dd => dd
        .addOption('ollama', 'Ollama (local) — recommended')
        .addOption('antigravity', 'Antigravity')
        .addOption('openai', 'Openai')
        .setValue(this.plugin.settings.embeddingProviderId)
        .onChange(async v => { this.plugin.settings.embeddingProviderId = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Embedding model name')
      .setDesc('Nomic-embed-text, text-embedding-3-small, etc.')
      .addText(t => t
        .setValue(this.plugin.settings.embeddingModelName)
        .onChange(async v => { this.plugin.settings.embeddingModelName = v; await this.plugin.saveSettings(); }));

    // =========================================
    // ENDPOINTS
    // =========================================
    new Setting(containerEl).setName('Endpoints').setHeading();

    new Setting(containerEl).setName('Ollama base URL').addText(t => t
      .setPlaceholder('http://localhost:11434')
      .setValue(this.plugin.settings.ollamaBaseUrl)
      .onChange(async v => { this.plugin.settings.ollamaBaseUrl = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl).setName('Antigravity base URL').addText(t => t
      .setPlaceholder('http://localhost:3100')
      .setValue(this.plugin.settings.antigravityBaseUrl)
      .onChange(async v => { this.plugin.settings.antigravityBaseUrl = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Openai base URL')
      .setDesc('Override for lm studio or other compatible apis')
      .addText(t => t
        .setPlaceholder('https://api.openai.com/v1')
        .setValue(this.plugin.settings.openaiBaseUrl)
        .onChange(async v => { this.plugin.settings.openaiBaseUrl = v; await this.plugin.saveSettings(); }));

    // =========================================
    // API KEYS
    // =========================================
    new Setting(containerEl).setName('API keys').setHeading();

    new Setting(containerEl)
      .setName('Openrouter API key')
      .setDesc('Get yours at openrouter.ai/keys')
      .addText(t => t
        .setPlaceholder('Sk-or-v1-...')
        .setValue(this.plugin.settings.openrouterApiKey)
        .onChange(async v => { this.plugin.settings.openrouterApiKey = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Openai API key')
      .setDesc('Used if embedding provider is openai (openrouter has no embedding API — use ollama or openai for embeddings)')
      .addText(t => t
        .setPlaceholder('Sk-...')
        .setValue(this.plugin.settings.openaiApiKey)
        .onChange(async v => { this.plugin.settings.openaiApiKey = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl).setName('Anthropic API key').addText(t => t
      .setPlaceholder('Sk-ant-...')
      .setValue(this.plugin.settings.anthropicApiKey)
      .onChange(async v => { this.plugin.settings.anthropicApiKey = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl).setName('Gemini API key').addText(t => t
      .setValue(this.plugin.settings.geminiApiKey)
      .onChange(async v => { this.plugin.settings.geminiApiKey = v; await this.plugin.saveSettings(); }));

    // =========================================
    // WORKSPACE MAPPING
    // =========================================
    new Setting(containerEl).setName('Workspace mapping').setHeading();

    new Setting(containerEl)
      .setName('About workspace mapping')
      .setDesc('Only the folders listed here will be mapped by the cartography engine. Nothing is mapped automatically. Add folders explicitly, or use the "map workspace folder..." command.');

    const pathsContainer = containerEl.createDiv();
    this.renderWorkspacePaths(pathsContainer);

    new Setting(containerEl)
      .setName('Add workspace folder')
      .setDesc('Full path to a project folder to make available for mapping')
      .addText(t => t
        .setPlaceholder('D:\\myproject')
        .setValue(this.tempPath)
        .onChange(v => { this.tempPath = v; }))
      .addButton(btn => btn
        .setButtonText('Browse...')
        .onClick(async () => {
          try {
            const electron = (window as unknown as { require: (mod: string) => unknown }).require('electron') as { remote: { dialog: { showOpenDialog: (opts: Record<string, unknown>) => Promise<{ canceled: boolean; filePaths: string[] }> } } };
            const result = await electron.remote.dialog.showOpenDialog({
              properties: ['openDirectory']
            });

            if (!result.canceled && result.filePaths.length > 0) {
              this.tempPath = result.filePaths[0];
              this.display();
              new Notice(`Selected: ${this.tempPath}`);
            }
          } catch (err) {
            console.warn('[Memory bridge] native dialog failed, falling back to webkit:', err);
            const input = document.createElement('input');
            input.type = 'file';
            // @ts-ignore webkitdirectory is not in TS types
            input.webkitdirectory = true;
            input.onchange = (e: Event) => {
              const files = (e.target as HTMLInputElement).files;
              if (files && files.length > 0) {
                // @ts-ignore path is an Electron-specific property on File
                const filePath: string = (files[0] as { path?: string }).path ?? files[0].webkitRelativePath;
                if (filePath) {
                  this.tempPath = filePath;
                  this.display();
                  new Notice(`Selected: ${filePath}`);
                } else {
                  new Notice('Error: could not resolve absolute path. Please copy-paste the path manually.');
                }
              }
            };
            input.click();
          }
        }))
      .addButton(btn => btn
        .setButtonText('Add')
        .setCta()
        .onClick(async () => {
          const path = this.tempPath?.trim();
          if (!path) {
            new Notice('Please enter a valid folder path.');
            return;
          }
          if (this.plugin.settings.workspacePaths.includes(path)) {
            new Notice('This folder is already in the list.');
            return;
          }
          this.plugin.settings.workspacePaths.push(path);
          await this.plugin.saveSettings();
          this.tempPath = '';
          this.display();
          new Notice(`Added workspace: ${path}`);
        }));

    // =========================================
    // STORAGE
    // =========================================
    new Setting(containerEl).setName('Vector storage').setHeading();

    new Setting(containerEl)
      .setName('Storage backend')
      .addDropdown(dd => dd
        .addOption('local-json-knn', 'Local JSON (exact knn)')
        .addOption('lancedb', 'Lancedb (future sidecar)')
        .setValue(this.plugin.settings.storageBackendId)
        .onChange(async v => { this.plugin.settings.storageBackendId = v; await this.plugin.saveSettings(); }));

    // =========================================
    // MCP SERVER
    // =========================================
    new Setting(containerEl).setName('Mcp server').setHeading();

    new Setting(containerEl)
      .setName('Enable mcp server')
      .setDesc('Expose memory tools to antigravity, claude desktop, cursor, vscode')
      .addToggle(t => t
        .setValue(this.plugin.settings.mcpEnabled)
        .onChange(async v => { this.plugin.settings.mcpEnabled = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Mcp server port')
      .addText(t => t
        .setValue(this.plugin.settings.mcpPort.toString())
        .onChange(async v => {
          const n = parseInt(v); if (!isNaN(n)) { this.plugin.settings.mcpPort = n; await this.plugin.saveSettings(); }
        }));

    new Setting(containerEl)
      .setName('Auto-configure AI clients')
      .setDesc('Injects the local mcp server URL into antigravity and claude desktop so you don\'t have to edit JSON manually.')
      .addButton(btn => btn
        .setButtonText('Auto-configure all')
        .setCta()
        .onClick(() => {
          try {
            const fs = (window as unknown as { require: (mod: string) => unknown }).require('fs') as NodeFS;
            const os = (window as unknown as { require: (mod: string) => unknown }).require('os') as NodeOS;
            const path = (window as unknown as { require: (mod: string) => unknown }).require('path') as NodePath;

            const homedir = os.homedir();
            const platform = os.platform();

            const configPaths = [
              path.join(homedir, '.gemini', 'antigravity', 'mcp_config.json'),
              platform === 'win32'
                ? path.join(homedir, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json')
                : path.join(homedir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
            ];

            let successCount = 0;

            for (const configPath of configPaths) {
              let config: Record<string, unknown> = {};
              if (fs.existsSync(configPath)) {
                try {
                  config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>;
                } catch (e) {
                  console.error(`Could not parse ${configPath}`, e);
                  config = {};
                }
              }

              if (!config.mcpServers) config.mcpServers = {};
              (config.mcpServers as Record<string, unknown>)['memory-bridge'] = {
                type: 'sse',
                serverURL: `http://localhost:${this.plugin.settings.mcpPort}/mcp`
              };

              const dir = path.dirname(configPath);
              if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
              }

              fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
              successCount++;
            }

            new Notice(`Auto-configured ${successCount} ai clients! please restart them.`);

          } catch (err) {
            console.error('[Memory bridge] failed to configure mcp clients:', err);
            new Notice('Failed to configure clients. See console for details.');
          }
        }));

    // =========================================
    // GOVERNANCE
    // =========================================
    new Setting(containerEl).setName('Memory governance').setHeading();

    new Setting(containerEl)
      .setName('Operation mode')
      .setDesc('Controls how autonomously the engine writes to your vault')
      .addDropdown(dd => dd
        .addOption('read-only', 'Read only — never writes')
        .addOption('suggest-only', 'Suggest only (default)')
        .addOption('assisted-update', 'Assisted update — auto-writes high-confidence maps')
        .addOption('fully-autonomous', 'Fully autonomous')
        .setValue(this.plugin.settings.operationMode)
        .onChange(async v => { this.plugin.settings.operationMode = v as 'read-only' | 'suggest-only' | 'assisted-update' | 'fully-autonomous'; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Confidence threshold')
      .setDesc('Minimum confidence (0.0–1.0) for assisted update writes')
      .addText(t => t
        .setValue(this.plugin.settings.confidenceThreshold.toString())
        .onChange(async v => {
          const n = parseFloat(v); if (!isNaN(n)) { this.plugin.settings.confidenceThreshold = n; await this.plugin.saveSettings(); }
        }));

    // =========================================
    // PERFORMANCE
    // =========================================
    new Setting(containerEl).setName('Performance').setHeading();

    new Setting(containerEl)
      .setName('Indexing debounce (ms)')
      .addText(t => t
        .setValue(this.plugin.settings.debounceMs.toString())
        .onChange(async v => {
          const n = parseInt(v); if (!isNaN(n)) { this.plugin.settings.debounceMs = n; await this.plugin.saveSettings(); }
        }));

    new Setting(containerEl)
      .setName('Embedding batch size')
      .addText(t => t
        .setValue(this.plugin.settings.batchSize.toString())
        .onChange(async v => {
          const n = parseInt(v); if (!isNaN(n)) { this.plugin.settings.batchSize = n; await this.plugin.saveSettings(); }
        }));
  }

  private renderWorkspacePaths(container: HTMLElement): void {
    container.empty();
    const paths = this.plugin.settings.workspacePaths;

    if (paths.length === 0) {
      new Setting(container).setName('No workspace folders added yet.').setDesc('Use "add workspace folder" below to get started.');
      return;
    }

    for (const path of paths) {
      new Setting(container)
        .setName(path)
        .addButton(btn => btn
          .setButtonText('Map now')
          .onClick(async () => {
            new Notice(`Memory bridge: mapping ${path}...`);
            await this.plugin.mapWorkspacePath(path);
            new Notice(`Memory bridge: mapped ${path} successfully!`);
          }))
        .addButton(btn => btn
          .setButtonText('Remove')
          .setWarning()
          .onClick(async () => {
            this.plugin.settings.workspacePaths = this.plugin.settings.workspacePaths.filter(p => p !== path);
            await this.plugin.saveSettings();
            this.display();
          }));
    }
  }
}
