import * as ts from 'typescript';

export interface ImportDeclaration {
  source: string;
  named: string[];
  defaultAlias?: string;
}

export interface CodeEntity {
  name: string;
  type: 'class' | 'interface' | 'function' | 'variable';
  startLine: number;
  endLine: number;
}

export interface ParsedModule {
  filePath: string;
  imports: ImportDeclaration[];
  exports: string[];
  entities: CodeEntity[];
}

export class ASTParser {
  /**
   * Parses a TypeScript or JavaScript file and extracts structural intelligence.
   */
  static parseFile(filePath: string, fileContent: string): ParsedModule {
    const sourceFile = ts.createSourceFile(
      filePath,
      fileContent,
      ts.ScriptTarget.Latest,
      true
    );

    const imports: ImportDeclaration[] = [];
    const exports: string[] = [];
    const entities: CodeEntity[] = [];

    const getLineMap = (pos: number) => sourceFile.getLineAndCharacterOfPosition(pos).line + 1;

    const visit = (node: ts.Node) => {
      // 1. Extract Imports
      if (ts.isImportDeclaration(node)) {
        const source = (node.moduleSpecifier as ts.StringLiteral).text;
        const decl: ImportDeclaration = { source, named: [] };
        
        if (node.importClause) {
          if (node.importClause.name) {
            decl.defaultAlias = node.importClause.name.text;
          }
          if (node.importClause.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
            decl.named = node.importClause.namedBindings.elements.map(e => e.name.text);
          }
        }
        imports.push(decl);
      }

      // 2. Extract Exports (Named/Default)
      if (ts.isExportDeclaration(node)) {
        if (node.exportClause && ts.isNamedExports(node.exportClause)) {
          exports.push(...node.exportClause.elements.map(e => e.name.text));
        }
      }
      if (ts.isExportAssignment(node)) {
        exports.push('default');
      }

      // 3. Extract Classes
      if (ts.isClassDeclaration(node) && node.name) {
        entities.push({
          name: node.name.text,
          type: 'class',
          startLine: getLineMap(node.getStart()),
          endLine: getLineMap(node.getEnd())
        });
        if (node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) {
          exports.push(node.name.text);
        }
      }

      // 4. Extract Interfaces
      if (ts.isInterfaceDeclaration(node) && node.name) {
        entities.push({
          name: node.name.text,
          type: 'interface',
          startLine: getLineMap(node.getStart()),
          endLine: getLineMap(node.getEnd())
        });
        if (node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) {
          exports.push(node.name.text);
        }
      }

      // 5. Extract Functions
      if (ts.isFunctionDeclaration(node) && node.name) {
        entities.push({
          name: node.name.text,
          type: 'function',
          startLine: getLineMap(node.getStart()),
          endLine: getLineMap(node.getEnd())
        });
        if (node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) {
          exports.push(node.name.text);
        }
      }

      // Continue traversal
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);

    return {
      filePath,
      imports,
      exports,
      entities
    };
  }
}
