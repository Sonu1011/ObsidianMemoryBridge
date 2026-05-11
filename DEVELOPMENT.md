# Development Guide: Obsidian Memory Bridge

This guide covers how to develop, build, and test the Memory Bridge plugin.

## Build Scripts

The plugin supports two build modes via `package.json`:

* **Development (Watch Mode)**: `npm run dev`
  Runs `esbuild` in watch mode. Any changes to TypeScript files will instantly re-compile `main.js`.
* **Production Build**: `npm run build`
  Runs a minified, optimized build for releasing the plugin.

## Local Hot Reload Workflow (Windows / Mac / Linux)

To develop effectively inside Obsidian, you should link this repository to your Obsidian Vault's plugins folder and use a Hot Reload plugin.

1. **Locate your Vault Plugins Folder**: `YourVaultPath/.obsidian/plugins/`
2. **Copy or Symlink**:
   On Windows (Run in Admin PowerShell):
   ```powershell
   New-Item -ItemType SymbolicLink -Path "C:\Path\To\Vault\.obsidian\plugins\obsidian-memory-bridge" -Target "D:\CustomAntigravityPlugin"
   ```
   *Alternatively, just clone the repo directly inside the `plugins` folder.*
3. **Run Dev Mode**:
   ```bash
   npm run dev
   ```
4. **Install Hot Reload**: Install the community plugin `Hot-Reload` in Obsidian. It will detect changes to `main.js` and automatically restart the Memory Bridge plugin.

## MCP Server Development

The Model Context Protocol (MCP) server runs embedded within the plugin's Node.js context inside Obsidian's Electron environment.

* During development, the MCP server will restart automatically when the plugin reloads (via Hot Reload).
* Ensure that the `onunload()` method correctly shuts down the MCP server to prevent port conflicts or memory leaks during hot reloads.
* External clients (like Antigravity or Claude Desktop) will connect via the exposed SSE/HTTP endpoint running on a local port (e.g., `3000` or configurable via settings).

## Windows Compatibility

The build scripts (`node esbuild.config.mjs`) are inherently cross-platform and rely entirely on Node.js. No bash scripts (`.sh`) are required to build the project.
