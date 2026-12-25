import * as ts from '../../typescript/index.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Write the comments in front of `node`, each on lines of its own.
 *
 * GDScript has only line comments. A block comment gets one `#` per source
 * line (`##` for a doc comment) rather than a string statement, the other
 * idiom: a string ends at its first `"""`, so commented-out code could run,
 * it reads `\\` as an escape, it is an expression where a `match` takes only
 * patterns, and Godot warns about it.
 */
export function emitLeadingComments(
  t: TransformerDelegate,
  node: ts.Node,
): void {
  emitLeadingCommentsAt(t, node.getFullStart());
}

/** The same for the comments on the lines after a source position. */
export function emitLeadingCommentsAt(
  t: TransformerDelegate,
  start: number,
): void {
  const { sourceFile } = t.ctx;
  const sourceText = sourceFile.getFullText();
  const ranges = ts.getLeadingCommentRanges(sourceText, start);
  for (const range of ranges ?? []) {
    const text = sourceText.slice(range.pos, range.end);
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(
      range.pos,
    );
    const write = (content: string, offset = 0) =>
      t.emitter.writeLine(content, line + 1 + offset, character);

    if (range.kind === ts.SyntaxKind.SingleLineCommentTrivia) {
      const content = text.replace(/^\/\/\s?/, '');
      // `// @gd.eval: code` is raw GDScript. Spaces after the colon are
      // ignored, tabs are kept as indentation.
      const raw = content.match(/^\s*@gd\.eval: *(.*)/);
      // Godot folds `#region` only without a space in it.
      const region = content.match(/^\s*(#(?:end)?region\b.*)/);
      write(raw ? raw[1]! : (region?.[1] ?? `# ${content}`));
      continue;
    }

    const isDoc = text.startsWith('/**') && text !== '/**/';
    const mark = isDoc ? '##' : '#';
    const lines = isDoc ? docLines(text) : blockLines(text, character);
    // The blank lines the opening delimiter stands on are gone.
    const skipped =
      text.slice(0, text.search(/[^/*\s]/)).split('\n').length - 1;
    lines.forEach((raw, i) => {
      const content = raw.trimEnd();
      write(content ? `${mark} ${content}` : mark, skipped + i);
    });
  }
}

/** The lines of a doc comment, without the `*` margin. */
function docLines(text: string): string[] {
  // The margin is horizontal space only: `\s` matches a newline, so a line
  // with nothing but `*` would eat the break after it and lose the blank
  // line, which is a paragraph break in a Godot doc comment.
  return text
    .replace(/^\/\*\*\s*/, '')
    .replace(/\s*\*\/$/, '')
    .replace(/^[ \t]*\*[ \t]?/gm, '')
    .trim()
    .split('\n');
}

/**
 * The lines of a `/* … *\/`, indented as written: often it is code. A `*`
 * margin goes, and otherwise the indent of the comment itself, `column` wide.
 */
function blockLines(text: string, column: number): string[] {
  const [first = '', ...rest] = text
    .slice(2, -2)
    .split(/\r?\n/)
    .map((line) => line.trimEnd());
  const written = rest.filter((line) => line.trim() !== '');
  const hasMargin =
    written.length > 0 && written.every((line) => /^\s*\*/.test(line));
  const indent = new RegExp(`^[ \\t]{0,${column}}`);
  const lines = [
    first.trim(),
    ...rest.map((line) =>
      hasMargin ? line.replace(/^\s*\* ?/, '') : line.replace(indent, ''),
    ),
  ];
  // Drop the blank lines the delimiters stand on.
  while (lines.length > 1 && lines[0]!.trim() === '') lines.shift();
  while (lines.length > 1 && lines.at(-1)!.trim() === '') lines.pop();
  return lines;
}
