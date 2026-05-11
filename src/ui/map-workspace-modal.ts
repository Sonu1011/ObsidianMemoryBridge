import { App, Modal, Setting } from 'obsidian';

/**
 * A simple modal that asks the user for a folder path to map,
 * then calls back with the result.
 */
export class MapWorkspaceModal extends Modal {
  private onSubmit: (path: string) => void;
  private path = '';

  constructor(app: App, onSubmit: (path: string) => void) {
    super(app);
    this.onSubmit = onSubmit;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.createEl('h2', { text: 'Map workspace folder' });
    contentEl.createEl('p', {
      text: 'Enter the full path of the project folder you want to map. The engine will scan its files and generate architecture notes into your vault.',
      cls: 'setting-item-description'
    });

    new Setting(contentEl)
      .setName('Folder path')
      .setDesc('e.g. D:\\ScribeRight\\APP  or  D:\\MyProject')
      .addText(text => {
        text.setPlaceholder('D:\\path\\to\\project')
          .onChange(v => { this.path = v; });
        // Submit on Enter
        text.inputEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && this.path.trim()) {
            this.submit();
          }
        });
        // Focus immediately
        setTimeout(() => text.inputEl.focus(), 50);
      });

    new Setting(contentEl)
      .addButton(btn => btn
        .setButtonText('Map folder')
        .setCta()
        .onClick(() => this.submit()))
      .addButton(btn => btn
        .setButtonText('Cancel')
        .onClick(() => this.close()));
  }

  private submit() {
    if (!this.path.trim()) return;
    this.close();
    this.onSubmit(this.path.trim());
  }

  onClose() {
    this.contentEl.empty();
  }
}
