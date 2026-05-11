import { ParsedModule } from './ast';

export class CartographySynthesizer {
  /**
   * Given an AST parsed module, generates an Obsidian Markdown note string
   * capturing its structure, classes, and dependencies via wikilinks.
   * 
   * In a full implementation, this might call a ChatProvider (LLM) to summarize the code,
   * but structurally we can build the dependency graph directly.
   */
  synthesizeArchitectureNote(module: ParsedModule): string {
    const lines: string[] = [];
    
    // Title
    const moduleName = module.filePath.split(/[/\\]/).pop() || 'Unknown Module';
    lines.push(`# Architecture: ${moduleName}`);
    lines.push('');
    
    // Dependencies (Imports) -> Wikilinks
    lines.push('## Dependencies');
    if (module.imports.length === 0) {
      lines.push('*No external dependencies.*');
    } else {
      for (const imp of module.imports) {
        // Create a wikilink. Obsidian will naturally wire this up in the graph view.
        lines.push(`- [[${imp.source}]]`);
      }
    }
    lines.push('');

    // Exports
    lines.push('## Exports');
    if (module.exports.length === 0) {
      lines.push('*No exports.*');
    } else {
      for (const exp of module.exports) {
        lines.push(`- \`${exp}\``);
      }
    }
    lines.push('');

    // Entities (Classes / Functions)
    lines.push('## Structural Entities');
    for (const entity of module.entities) {
      lines.push(`### ${entity.type.toUpperCase()}: ${entity.name}`);
      lines.push(`*Lines ${entity.startLine} - ${entity.endLine}*`);
      lines.push('');
    }

    return lines.join('\n');
  }
}
