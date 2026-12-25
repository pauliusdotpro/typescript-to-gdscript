/**
 * Comments, GD→TS. A `#` may follow any token in GDScript, and tree-sitter
 * hangs it on whichever node surrounds that spot, so no emitter sees them all.
 * {@link CommentTracker} knows every comment of the file and which ones are
 * out; whoever emits a statement or member asks it for the rest, so none is
 * dropped without a word.
 *
 * Where a comment goes: one behind a statement stays there, unless it is a doc
 * comment, which has to come before what it documents, or the statement is a
 * block. One behind the `:` of a block becomes the block's first line, one in
 * the middle of a statement moves above it.
 */
import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';

export class CommentTracker {
  private readonly pending = new Map<number, SyntaxNode>();

  constructor(root: SyntaxNode) {
    for (const node of root.descendantsOfType(SyntaxType.Comment)) {
      this.pending.set(node.startIndex, node);
    }
  }

  markEmitted(node: SyntaxNode): void {
    this.pending.delete(node.startIndex);
  }

  isPending(node: SyntaxNode): boolean {
    return this.pending.has(node.startIndex);
  }

  /** Take the comments between two source positions that aren't out yet. */
  take(from: number, to: number): SyntaxNode[] {
    const taken: SyntaxNode[] = [];
    for (const [index, node] of this.pending) {
      if (index >= from && index < to) taken.push(node);
    }
    for (const node of taken) this.markEmitted(node);
    return taken;
  }
}

function commentContent(node: SyntaxNode): { text: string; isDoc: boolean } {
  const isDoc = node.text.startsWith('##');
  return { text: node.text.slice(isDoc ? 2 : 1).trim(), isDoc };
}

/** `*` + `/` inside a block comment would end it. */
function blockSafe(text: string): string {
  return text.replace(/\*\//g, '* /');
}

/** A comment on a line of its own: `## x` → a doc comment, `# x` → `// x`. */
export function emitCommentLine(node: SyntaxNode, ctx: GdToTsContext): string {
  ctx.comments.markEmitted(node);
  const { text, isDoc } = commentContent(node);
  return isDoc ? `/** ${blockSafe(text)} */` : `// ${text}`;
}

/** A comment between the parts of an expression. */
export function emitBlockStyleComment(
  node: SyntaxNode,
  ctx: GdToTsContext,
): string {
  ctx.comments.markEmitted(node);
  return `/* ${blockSafe(commentContent(node).text)} */`;
}

/**
 * Put comments that stood behind something in front of it, among the lines
 * already leading it. Godot reads a member's documentation from the lines
 * right above it, so a plain comment may not get between.
 */
export function mergeLeadingComments(
  leading: readonly string[],
  moved: readonly string[],
): string[] {
  const isDoc = (line: string) => line.trimStart().startsWith('/**');
  let docStart = leading.length;
  while (docStart > 0 && isDoc(leading[docStart - 1]!)) docStart--;
  return [
    ...leading.slice(0, docStart),
    ...moved.filter((line) => !isDoc(line)),
    ...leading.slice(docStart),
    ...moved.filter(isDoc),
  ];
}

/** Comment lines for everything between two positions that isn't out yet. */
export function takeCommentLines(
  from: number,
  to: number,
  ctx: GdToTsContext,
  indent: string,
): string[] {
  return ctx.comments
    .take(from, to)
    .map((node) => `${indent}${emitCommentLine(node, ctx)}`);
}

/**
 * `text`, the TypeScript for `node`, with a plain comment that ends its line in
 * GDScript behind it. A doc comment has to come first, and behind a block the
 * comment would look like it is about the `}`: both are left for
 * {@link takeTrailingComment}, which has to run after this.
 */
export function withTrailingComment(
  text: string,
  node: SyntaxNode,
  next: SyntaxNode | undefined,
  ctx: GdToTsContext,
): string {
  const isPlain =
    next?.type === SyntaxType.Comment &&
    next.startPosition.row === node.endPosition.row &&
    ctx.comments.isPending(next) &&
    !commentContent(next).isDoc;
  return isPlain && text.endsWith(';')
    ? `${text} ${emitCommentLine(next, ctx)}`
    : text;
}

/**
 * The comment after `node` on the line it ends on, as the lines to put above
 * it. `next` is its following sibling.
 */
export function takeTrailingComment(
  node: SyntaxNode,
  next: SyntaxNode | undefined,
  ctx: GdToTsContext,
  indent: string,
): string[] {
  const trails =
    next?.type === SyntaxType.Comment &&
    next.startPosition.row === node.endPosition.row &&
    ctx.comments.isPending(next);
  return trails ? [`${indent}${emitCommentLine(next, ctx)}`] : [];
}
