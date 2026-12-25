/**
 * Repairs to GDScript source where tree-sitter-gdscript reads less than Godot
 * does. They keep the meaning: a string, and every line one runs over, stays as
 * it is, and nothing moves to another line.
 */

interface LineScan {
  /** Per line: does it start inside a string that began above it? */
  startsInString: boolean[];
  /** Per line: the column of its comment, or -1. */
  commentColumn: number[];
  /** Node paths with a `%` in them (`$%A`, `$A/%B`), the `$` left out. */
  nodePaths: Array<{ line: number; column: number; path: string }>;
}

function scanLines(source: string): LineScan {
  const startsInString = [false];
  const commentColumn = [-1];
  const nodePaths: LineScan['nodePaths'] = [];
  let quote: string | null = null;
  let lineStart = 0;
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!;
    if (char === '\n') {
      startsInString.push(quote !== null);
      commentColumn.push(-1);
      lineStart = i + 1;
      continue;
    }
    if (quote !== null) {
      // Also in a raw string a `\"` does not end it. A line break behind the
      // backslash still has to be counted above.
      if (char === '\\' && source[i + 1] !== '\n') i++;
      else if (source.startsWith(quote, i)) {
        i += quote.length - 1;
        quote = null;
      }
      continue;
    }
    if (char === '#') {
      commentColumn[commentColumn.length - 1] = i - lineStart;
      const end = source.indexOf('\n', i);
      if (end === -1) break;
      i = end - 1;
      continue;
    }
    if (char === '$') {
      const path = /^[\w/%]+/.exec(source.slice(i + 1, i + 300))?.[0] ?? '';
      if (/(^|\/)%\w/.test(path)) {
        const column = i + 1 - lineStart;
        nodePaths.push({ line: commentColumn.length - 1, column, path });
      }
      i += path.length;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = source.startsWith(char.repeat(3), i) ? char.repeat(3) : char;
      i += quote.length - 1;
    }
  }
  return { startsInString, commentColumn, nodePaths };
}

/**
 * - `$%Name` and `$A/%Name` are not read: quote the path.
 * - `#"` (no space) is not read as a comment: put one in.
 * - `#region` is not read as a comment: make it one that keeps the marker,
 *   which editors fold in TypeScript, too (`// #region`).
 * - A comment indented less than the block it stands in ends that block, which
 *   it doesn't in GDScript: align it with the next line of code.
 */
export function fixSource(source: string): string {
  const lines = source.split('\n');
  const { startsInString, commentColumn, nodePaths } = scanLines(source);
  for (const { line, column, path } of nodePaths.reverse()) {
    const text = lines[line]!;
    const rest = text.slice(column + path.length);
    lines[line] = `${text.slice(0, column)}"${path}"${rest}`;
    if (commentColumn[line] !== -1) commentColumn[line]! += 2;
  }
  const indentOf = (line: string) => /^[ \t]*/.exec(line)![0];

  // Bottom-up, so each comment finds the indentation of the code below it.
  let codeIndent: string | null = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    if (startsInString[i]) continue;
    const column = commentColumn[i]!;
    if (column === -1) {
      if (line.trim() !== '') codeIndent = indentOf(line);
      continue;
    }
    const before = line.slice(0, column);
    const comment = line
      .slice(column)
      .replace(/^#(?=(end)?region\b)/, '# #')
      .replace(/^(##?)(?=[^\s#])/, '$1 ')
      .replace(/^##(?=#)/, '## ');
    const isOwnLine = before.trim() === '';
    if (!isOwnLine) codeIndent = indentOf(line);
    const isTooShallow =
      isOwnLine && codeIndent !== null && before.length < codeIndent.length;
    lines[i] = (isTooShallow ? codeIndent! : before) + comment;
  }
  return lines.join('\n');
}
