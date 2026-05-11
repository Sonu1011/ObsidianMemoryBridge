# Obsidian Memory Bridge

A provider-agnostic memory system and Model Context Protocol (MCP) server for AI-assisted coding and research workflows. This plugin turns your Obsidian vault into a powerful, locally-served context engine for AI tools like Antigravity and Claude Desktop.

## Features
- **MCP Server**: Hosts a local SSE server for AI agents to query your workspace map.
- **Auto-Configuration**: Instantly configure Antigravity and Claude Desktop directly from Obsidian with a single click.
- **Provider Agnostic**: Use Ollama (local) or OpenAI for embeddings.
- **Governance**: Choose your preferred operation mode (read-only, suggest-only, etc.) to control how AI writes to your vault.

## Installation

### Method 1: Community Plugins (Coming Soon)
Once approved, you will be able to search for "Memory Bridge" inside the Obsidian Community Plugins directory.

### Method 2: BRAT (Beta Reviewers Auto-update Tool)
1. Install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin from the Obsidian Community Plugins browser.
2. Enable BRAT in your settings.
3. Open the command palette and run `BRAT: Add a beta plugin for testing`.
4. Enter the GitHub repository URL for this plugin.
5. Enable the plugin in your Obsidian settings.

### Method 3: Manual Installation
1. Download the latest release from the [Releases page](../../releases).
2. Extract the `main.js`, `manifest.json`, and `versions.json` files.
3. Place them inside your vault at `<VaultFolder>/.obsidian/plugins/obsidian-memory-bridge/`.
4. Restart Obsidian and enable the plugin in Settings.

## Connecting to AI Agents

Once the plugin is installed and enabled:

1. Go to Obsidian Settings > **Memory Bridge**.
2. Scroll down to the **Auto-Configure AI Clients** section.
3. Click **Auto-Configure All**.
4. Restart your AI client (Antigravity or Claude Desktop).

*If you prefer to configure it manually, simply add this to your `mcp_config.json` (or `claude_desktop_config.json`):*

```json
{
  "mcpServers": {
    "obsidian-memory-bridge": {
      "type": "sse",
      "serverURL": "http://localhost:3000/sse"
    }
  }
}
```

## Community Submission Guide
*(For Developers)*
To submit this plugin to the community list:
1. Ensure `main.js`, `manifest.json`, and `versions.json` are part of a GitHub release.
2. Fork `obsidianmd/obsidian-releases`.
3. Add the repository to `community-plugins.json`.
4. Submit a Pull Request.
