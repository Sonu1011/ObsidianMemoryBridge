import { App, PluginSettingTab, Setting, Notice, Modal } from 'obsidian';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import MemoryBridgePlugin from '../main';
import {
  fetchOllamaModels,
  fetchOpenRouterModels,
  fetchOpenAIModels,
  fetchOpenAIEmbeddingModels,
  fetchOpenAICompatibleModels,
  fetchAnthropicModels,
  fetchGeminiModels,
  fetchGeminiEmbeddingModels,
  fetchAntigravityModels,
} from './model-registry';

export class MemoryBridgeSettingTab extends PluginSettingTab {
  plugin: MemoryBridgePlugin;
  private tempPath: string = '';

  // Model cache: keyed by "chat:{providerId}" or "emb:{providerId}"
  private chatModelCache = new Map<string, string[]>();
  private embModelCache  = new Map<string, string[]>();
  private chatLoading    = false;
  private embLoading     = false;
  /** Stores fetch error messages so renderModelDropdown can surface them */
  private modelErrors    = new Map<string, string>();
  /** Persistent container for the workspace paths list — updated in-place */
  private pathsContainer: HTMLElement | null = null;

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
        .onChange(async v => {
          this.plugin.settings.chatProviderId = v;
          await this.plugin.saveSettings();
          // Clear cache for new provider so models are re-fetched
          this.chatModelCache.delete(v);
          this.display();
        }));

    this.renderModelDropdown(
      containerEl,
      'Chat model',
      'Select a model for the chosen provider, or enter a custom name.',
      this.plugin.settings.chatProviderId,
      this.chatModelCache,
      this.chatLoading,
      this.plugin.settings.chatModelName,
      async v => { this.plugin.settings.chatModelName = v; await this.plugin.saveSettings(); },
      /* isChat */ true,
    );

    new Setting(containerEl)
      .setName('Embedding provider')
      .setDesc('Model used for memory vectors, must be separate from openrouter (no embedding API).')
      .addDropdown(dd => dd
        .addOption('ollama', 'Ollama (local) — recommended')
        .addOption('antigravity', 'Antigravity')
        .addOption('openai', 'Openai')
        .setValue(this.plugin.settings.embeddingProviderId)
        .onChange(async v => {
          this.plugin.settings.embeddingProviderId = v;
          await this.plugin.saveSettings();
          this.embModelCache.delete(v);
          this.display();
        }));

    this.renderModelDropdown(
      containerEl,
      'Embedding model',
      'Select an embedding model for the chosen provider.',
      this.plugin.settings.embeddingProviderId,
      this.embModelCache,
      this.embLoading,
      this.plugin.settings.embeddingModelName,
      async v => { this.plugin.settings.embeddingModelName = v; await this.plugin.saveSettings(); },
      /* isChat */ false,
    );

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
      .addText(t => {
        t.setPlaceholder('sk-or-v1-...')
          .setValue(this.plugin.settings.openrouterApiKey)
          .onChange(async v => {
            this.plugin.settings.openrouterApiKey = v;
            await this.plugin.saveSettings();
            this.clearCacheAndDisplay('openrouter');
          });
        t.inputEl.type = 'password';
        t.inputEl.addEventListener('blur', async () => {
          if (this.plugin.settings.openrouterApiKey !== t.inputEl.value) {
            this.plugin.settings.openrouterApiKey = t.inputEl.value;
            await this.plugin.saveSettings();
            this.clearCacheAndDisplay('openrouter');
          }
        });
      });

    new Setting(containerEl)
      .setName('Openai API key')
      .setDesc('Used if embedding provider is openai (openrouter has no embedding API — use ollama or openai for embeddings)')
      .addText(t => {
        t.setPlaceholder('sk-...')
          .setValue(this.plugin.settings.openaiApiKey)
          .onChange(async v => {
            this.plugin.settings.openaiApiKey = v;
            await this.plugin.saveSettings();
            this.clearCacheAndDisplay('openai');
            this.clearCacheAndDisplay('openai-compatible');
          });
        t.inputEl.type = 'password';
        t.inputEl.addEventListener('blur', async () => {
          if (this.plugin.settings.openaiApiKey !== t.inputEl.value) {
            this.plugin.settings.openaiApiKey = t.inputEl.value;
            await this.plugin.saveSettings();
            this.clearCacheAndDisplay('openai');
            this.clearCacheAndDisplay('openai-compatible');
          }
        });
      });

    new Setting(containerEl).setName('Anthropic API key').addText(t => {
      t.setPlaceholder('sk-ant-...')
        .setValue(this.plugin.settings.anthropicApiKey)
        .onChange(async v => {
          this.plugin.settings.anthropicApiKey = v;
          await this.plugin.saveSettings();
          this.clearCacheAndDisplay('anthropic');
        });
      t.inputEl.type = 'password';
      t.inputEl.addEventListener('blur', async () => {
        if (this.plugin.settings.anthropicApiKey !== t.inputEl.value) {
          this.plugin.settings.anthropicApiKey = t.inputEl.value;
          await this.plugin.saveSettings();
          this.clearCacheAndDisplay('anthropic');
        }
      });
    });

    new Setting(containerEl).setName('Gemini API key').addText(t => {
      t.setValue(this.plugin.settings.geminiApiKey)
        .onChange(async v => {
          this.plugin.settings.geminiApiKey = v;
          await this.plugin.saveSettings();
          this.clearCacheAndDisplay('gemini');
        });
      t.inputEl.type = 'password';
      t.inputEl.addEventListener('blur', async () => {
        if (this.plugin.settings.geminiApiKey !== t.inputEl.value) {
          this.plugin.settings.geminiApiKey = t.inputEl.value;
          await this.plugin.saveSettings();
          this.clearCacheAndDisplay('gemini');
        }
      });
    });

    // =========================================
    // WORKSPACE MAPPING
    // =========================================
    new Setting(containerEl).setName('Workspace mapping').setHeading();

    new Setting(containerEl)
      .setName('About workspace mapping')
      .setDesc('Only the folders listed here will be mapped by the cartography engine. Nothing is mapped automatically. Add folders explicitly, or use the "map workspace folder..." command.');

    this.pathsContainer = containerEl.createDiv();
    this.renderWorkspacePaths(this.pathsContainer);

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
        .onClick(async () => {
          try {
            new Notice('Auto-configuring AI clients...');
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

            if (successCount > 0) {
              new Notice(`✅ Auto-configured ${successCount} AI clients! Please restart them.`);
            } else {
              new Notice('⚠ No AI clients could be configured.');
            }

          } catch (err) {
            console.error('[Memory bridge] failed to configure mcp clients:', err);
            new Notice('❌ Failed to configure clients. See console for details.');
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
            // Success/failure notices are emitted by the cartographer itself
          }))
        .addButton(btn => btn
          .setButtonText('Remove')
          .setWarning()
          .onClick(() => {
            new ConfirmDeleteModal(this.app, path, async () => {
              new Notice(`Memory bridge: removing "${path.split(/[\/\\]/).pop()}"...`);
              await this.plugin.removeWorkspacePath(path);
              new Notice(`Removed workspace and deleted vault folder for "${path.split(/[\/\\]/).pop()}".`);
              this.display();
            }).open();
          }));
    }
  }

  // ─────────────────────────────────────────────────────────────
  // Model dropdown helpers
  // ─────────────────────────────────────────────────────────────

  /**
   * Clears the caches for a specific provider and updates the display.
   * Useful when API keys change and models must be re-fetched.
   */
  private clearCacheAndDisplay(providerId: string): void {
    this.chatModelCache.delete(providerId);
    this.embModelCache.delete(providerId);
    this.modelErrors.delete(`chat:${providerId}`);
    this.modelErrors.delete(`emb:${providerId}`);
    if (this.containerEl.isConnected) {
      this.display();
    }
  }

  /**
   * Renders a model-selection row with:
   *   • a dropdown populated from the cache (or "Loading…")
   *   • a hidden text input that appears when the user picks "✎ Custom…"
   * Triggers a background fetch if the cache is cold.
   */
  private renderModelDropdown(
    container: HTMLElement,
    name: string,
    desc: string,
    providerId: string,
    cache: Map<string, string[]>,
    isLoading: boolean,
    currentValue: string,
    onChange: (v: string) => Promise<void>,
    isChat: boolean,
  ): void {
    const CUSTOM = '__custom__';
    const errKey = (isChat ? 'chat:' : 'emb:') + providerId;

    // Kick off async fetch if not cached yet
    if (!cache.has(providerId) && !isLoading) {
      void this.loadModels(providerId, cache, isChat);
      return; // will re-render once loaded
    }

    const models = cache.get(providerId) ?? [];
    const fetchError = this.modelErrors.get(errKey);
    const isCustomValue = currentValue !== '' && !models.includes(currentValue);
    // Open custom input by default when fetch failed or list is empty
    const defaultCustom = !!fetchError || (models.length === 0);

    const finalDesc = fetchError
      ? `⚠ ${fetchError}`
      : (models.length > 0 ? desc : `${desc} — no models returned, enter one manually.`);

    const setting = new Setting(container).setName(name).setDesc(finalDesc);

    // Add a ⟳ Refresh button for ALL providers (every one now has a live API)
    setting.addExtraButton(btn => btn
      .setIcon('refresh-cw')
      .setTooltip('Refresh model list from provider API')
      .onClick(() => {
        cache.delete(providerId);
        this.modelErrors.delete(errKey);
        this.display();
      }));

    let customInputEl: HTMLInputElement | null = null;

    setting.addDropdown(dd => {
      if (models.length === 0) {
        dd.addOption('__none__', fetchError ? '— fetch failed —' : '— no models loaded —');
        dd.addOption(CUSTOM, '✎  Enter custom model…');
        dd.setValue(CUSTOM);
      } else {
        // If the saved value is not in the live list, keep it selectable at the top
        if (isCustomValue) {
          dd.addOption(currentValue, `${currentValue} ✎`);
        }
        for (const m of models) {
          dd.addOption(m, m);
        }
        dd.addOption(CUSTOM, '✎  Enter custom model…');
        dd.setValue(isCustomValue ? currentValue : currentValue || (models[0] ?? ''));
      }

      dd.onChange(async v => {
        if (v === CUSTOM || v === '__none__') {
          if (customInputEl) { wrap.style.display = ''; customInputEl.focus(); }
        } else {
          wrap.style.display = 'none';
          await onChange(v);
        }
      });
    });

    // Custom text input — appended to the parent container as a sibling AFTER
    // the setting row so it renders as a full-width block below the dropdown.
    const wrap = container.createDiv();
    wrap.style.cssText = [
      `display:${defaultCustom || isCustomValue ? '' : 'none'}`,
      'padding:4px 12px 10px 12px',
      'margin-top:-8px',   // pull up tight under the setting row
    ].join(';');

    const inp = wrap.createEl('input', {
      type: 'text',
      placeholder: 'Exact model name, e.g. my-provider/my-model-id',
    }) as HTMLInputElement;
    inp.value = isCustomValue ? currentValue : '';
    inp.style.cssText = [
      'width:100%',
      'box-sizing:border-box',
      'padding:6px 10px',
      'height:32px',
      'font-size:var(--font-text-size)',
      'background:var(--background-primary)',
      'color:var(--text-normal)',
      'border:1px solid var(--background-modifier-border)',
      'border-radius:4px',
      'outline:none',
    ].join(';');
    customInputEl = inp;

    if (isCustomValue) wrap.style.display = '';

    inp.addEventListener('keydown', async (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        const v = inp.value.trim();
        if (v) { await onChange(v); this.display(); }
      }
    });
    inp.addEventListener('blur', async () => {
      const v = inp.value.trim();
      if (v && v !== currentValue) { await onChange(v); }
    });
  }

  /**
   * Fetches models for the given provider into `cache`, then re-renders.
   * For Ollama → hits the local REST API.
   * For OpenRouter → hits the OpenRouter API (needs API key).
   * All others → uses the static registry immediately.
   */
  private async loadModels(
    providerId: string,
    cache: Map<string, string[]>,
    isChat: boolean,
  ): Promise<void> {
    if (isChat) this.chatLoading = true; else this.embLoading = true;

    const s = this.plugin.settings;
    let result;

    if (isChat) {
      switch (providerId) {
        case 'ollama':            result = await fetchOllamaModels(s.ollamaBaseUrl); break;
        case 'openrouter':        result = await fetchOpenRouterModels(s.openrouterApiKey); break;
        case 'openai':            result = await fetchOpenAIModels(s.openaiApiKey, s.openaiBaseUrl); break;
        case 'openai-compatible': result = await fetchOpenAICompatibleModels(s.openaiBaseUrl, s.openaiApiKey); break;
        case 'anthropic':         result = await fetchAnthropicModels(s.anthropicApiKey); break;
        case 'gemini':            result = await fetchGeminiModels(s.geminiApiKey); break;
        case 'antigravity':       result = await fetchAntigravityModels(s.antigravityBaseUrl); break;
        default: result = { models: [], fromApi: false, error: `Unknown provider: ${providerId}` };
      }
    } else {
      switch (providerId) {
        case 'ollama':      result = await fetchOllamaModels(s.ollamaBaseUrl); break;
        case 'openai':      result = await fetchOpenAIEmbeddingModels(s.openaiApiKey, s.openaiBaseUrl); break;
        case 'antigravity': result = await fetchAntigravityModels(s.antigravityBaseUrl); break;
        case 'gemini':      result = await fetchGeminiEmbeddingModels(s.geminiApiKey); break;
        default: result = { models: [], fromApi: false, error: `Embedding not supported for provider: ${providerId}` };
      }
    }

    const errKey = (isChat ? 'chat:' : 'emb:') + providerId;
    cache.set(providerId, result.models);
    if (result.error) this.modelErrors.set(errKey, result.error);
    else this.modelErrors.delete(errKey);

    if (isChat) this.chatLoading = false; else this.embLoading = false;

    // Re-render only the full settings panel — but guard against the panel
    // having been destroyed (user closed settings) to avoid stale re-renders.
    if (this.containerEl.isConnected) {
      this.display();
    }
  }
}

/** Modal that asks the user to confirm before deleting a workspace mapping and its vault folder. */
class ConfirmDeleteModal extends Modal {
  private workspacePath: string;
  private onConfirm: () => Promise<void>;

  constructor(app: App, workspacePath: string, onConfirm: () => Promise<void>) {
    super(app);
    this.workspacePath = workspacePath;
    this.onConfirm = onConfirm;
  }

  onOpen() {
    const { contentEl } = this;
    const projectName = this.workspacePath.split(/[\/\\]/).pop() ?? this.workspacePath;

    contentEl.createEl('h2', { text: 'Remove workspace mapping?' });
    contentEl.createEl('p', {
      text: `This will remove "${projectName}" from the workspace list and permanently delete the "Projects/${projectName}" folder from your vault (all notes inside will be lost).`
    });

    const btnRow = contentEl.createDiv({ cls: 'modal-button-container' });

    btnRow.createEl('button', { text: 'Cancel', cls: 'mod-secondary' }).addEventListener('click', () => {
      this.close();
    });

    const confirmBtn = btnRow.createEl('button', { text: 'Remove & delete vault folder', cls: 'mod-warning' });
    confirmBtn.addEventListener('click', async () => {
      this.close();
      await this.onConfirm();
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}
