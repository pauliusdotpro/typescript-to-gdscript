import type { SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';

/** Report something at a GDScript node, with the file and line it is on. */
export function report(
  node: SyntaxNode,
  ctx: GdToTsContext,
  severity: 'error' | 'warning',
  message: string,
): void {
  ctx.diagnostics.push({
    message,
    severity,
    file: ctx.filePath,
    line: node.startPosition.row + 1,
    column: node.startPosition.column + 1,
  });
}

/** A construct TypeScript output can't carry: an error, never a guess. */
export function reportUnconvertible(
  node: SyntaxNode,
  ctx: GdToTsContext,
  what: string,
): void {
  report(node, ctx, 'error', `Can't convert ${what} to TypeScript.`);
}

/**
 * Report what the parser could not read. Conversion skips over such a spot, so
 * without this the code there would be gone from the output unannounced.
 */
export function reportSyntaxErrors(root: SyntaxNode, ctx: GdToTsContext): void {
  if (!root.hasError) return;
  const visit = (node: SyntaxNode): void => {
    if (node.isError || node.isMissing) {
      const [line = ''] = node.text.split('\n');
      const what = node.isMissing ? `missing \`${node.type}\`` : `\`${line}\``;
      report(
        node,
        ctx,
        'error',
        `Can't read this GDScript (${what}), so it is missing from the ` +
          'converted file. Convert the spot by hand.',
      );
      return;
    }
    if (node.hasError) for (const child of node.children) visit(child);
  };
  visit(root);
}
