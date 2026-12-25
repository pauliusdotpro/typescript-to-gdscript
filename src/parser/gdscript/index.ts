import TreeSitter from 'tree-sitter';
import type { SyntaxNode } from './types.ts';
import GDScript from 'tree-sitter-gdscript';

export class GDScriptParser {
  private parser: TreeSitter;

  constructor() {
    this.parser = new TreeSitter();
    this.parser.setLanguage(GDScript as TreeSitter.Language);
  }

  parse(source: string): SyntaxNode {
    const tree = this.parser.parse(source);
    return tree.rootNode as unknown as SyntaxNode;
  }

  parseFile(source: string, previousTree?: TreeSitter.Tree): TreeSitter.Tree {
    return this.parser.parse(source, previousTree);
  }
}
