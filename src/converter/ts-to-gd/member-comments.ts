/**
 * Comments that share a line with a class member, an enum value or a lifted
 * declaration. `emitLeadingComments` covers the ones on the lines above.
 *
 * TypeScript's scanner gives a comment on the line where a declaration ends to
 * that declaration, and so does GDScript (`var x = 1 ## doc of x`).
 */
import * as ts from '../../typescript/index.ts';
import { emitInnerComments } from './inline-comments.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** The comments from `pos` to the end of its line, and if they end that line. */
export function sameLineComments(
  t: TransformerDelegate,
  pos: number,
): { ranges: ts.CommentRange[]; texts: string[]; endsLine: boolean } {
  const source = t.ctx.sourceFile.text;
  const ranges = ts.getTrailingCommentRanges(source, pos) ?? [];
  const last = ranges.at(-1);
  if (!last) return { ranges, texts: [], endsLine: true };
  return {
    ranges,
    texts: ranges.map((r) => gdComment(source.slice(r.pos, r.end))),
    // Nothing after punctuation claims them either.
    endsLine: /^[ \t]*(?:[}),\r\n]|$)/.test(source.slice(last.end)),
  };
}

/** One comment as a one-line GDScript comment, `##` for a doc comment. */
export function gdComment(text: string): string {
  const isDoc = text.startsWith('/**') && text !== '/**/';
  const content = text.startsWith('//')
    ? text.slice(2)
    : text
        .slice(isDoc ? 3 : 2, -2)
        .replace(/^[ \t]*\*[ \t]?/gm, '')
        .replace(/\s+/g, ' ');
  return `${isDoc ? '##' : '#'} ${content.trim()}`.trimEnd();
}

/**
 * The comments above a declaration, plus the ones before it on the same line
 * (`{ /** doc *\/ x: int = 1; }`), which the scanner leaves out.
 */
export function emitDeclarationComments(
  t: TransformerDelegate,
  node: ts.Node,
  opts?: { first?: boolean },
): void {
  const { texts, endsLine } = sameLineComments(t, node.getFullStart());
  if (opts?.first || !endsLine) {
    const pos = t.getLineAndCol(node);
    for (const text of texts) t.emitter.writeLine(text, pos.line, pos.col);
  }
  // In front of a doc comment, which has to touch what it documents.
  emitInnerComments(t, node);
  t.emitLeadingComments(node);
}

/**
 * The comments after a declaration, on the line it ends on. `end` is where it
 * ends when that is not `node.end` (an enum value's comma). After a function
 * they get a line of their own, as plain comments: a `##` there would document
 * whatever comes next.
 */
export function emitTrailingComments(
  t: TransformerDelegate,
  node: ts.Node,
  opts?: { end?: number; ownLine?: boolean },
): void {
  const { texts, endsLine } = sameLineComments(t, opts?.end ?? node.end);
  if (!endsLine || texts.length === 0) return;
  if (!opts?.ownLine) {
    t.emitter.appendToLastLine(` ${texts.join(' ')}`);
    return;
  }
  const pos = t.getLineAndCol(node);
  for (const text of texts) {
    t.emitter.writeLine(text.replace(/^##/, '#'), pos.line, pos.col);
  }
}
