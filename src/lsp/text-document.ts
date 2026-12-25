import { fileURLToPath } from 'url';
import type { Position, Range, TextChange } from './protocol.ts';

/** What ends a line for the protocol, and what else does for TypeScript. */
const LSP_LINE_END = /\r\n|\n|\r/g;
const TS_LINE_END = /\r\n|[\n\r\u2028\u2029]/g;

function lineStarts(text: string, lineEnd: RegExp): number[] {
  const starts = [0];
  for (const match of text.matchAll(lineEnd)) {
    starts.push(match.index + match[0].length);
  }
  return starts;
}

/** An open buffer. Columns are UTF-16 code units, as in JavaScript strings. */
export class TextDocument {
  readonly uri: string;
  /** The file it is, for a `file:` URI. */
  readonly path: string | undefined;
  version: number;
  text: string;
  private starts: number[] | undefined;

  constructor(uri: string, version: number, text: string) {
    this.uri = uri;
    this.path = uriToPath(uri);
    this.version = version;
    this.text = text;
  }

  update(version: number, changes: readonly TextChange[]): void {
    for (const { range, text } of changes) {
      if (range) {
        const start = this.offsetAt(range.start);
        const end = Math.max(start, this.offsetAt(range.end));
        this.text = this.text.slice(0, start) + text + this.text.slice(end);
      } else {
        this.text = text;
      }
      this.starts = undefined;
    }
    this.version = version;
  }

  offsetAt({ line, character }: Position): number {
    const starts = this.lspStarts();
    if (line >= starts.length) return this.text.length;
    return Math.min(starts[line]! + character, this.endOfLine(line));
  }

  positionAt(offset: number): Position {
    const starts = this.lspStarts();
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (starts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return { line: low, character: offset - starts[low]! };
  }

  /**
   * From a position of a diagnostic, counted from 1 as TypeScript counts, to
   * the end of the line: how long the wrong part is isn't known. The text may
   * have changed since, so any position gives a range that exists.
   */
  rangeFrom(line: number, column: number): Range {
    const starts = lineStarts(this.text, TS_LINE_END);
    const start = starts[Math.min(Math.max(line, 1), starts.length) - 1]!;
    const { line: lspLine } = this.positionAt(start);
    const lineEnd = this.endOfLine(lspLine);
    const content = this.text.slice(start, lineEnd).trimEnd().length;
    const from = Math.min(start + Math.max(column, 1) - 1, lineEnd);
    const to = Math.max(start + content, Math.min(from + 1, lineEnd));
    return { start: this.positionAt(from), end: this.positionAt(to) };
  }

  private lspStarts(): number[] {
    return (this.starts ??= lineStarts(this.text, LSP_LINE_END));
  }

  /** The offset after the last character of a line, before what ends it. */
  private endOfLine(line: number): number {
    const next = this.lspStarts()[line + 1];
    if (next === undefined) return this.text.length;
    return this.text.startsWith('\r\n', next - 2) ? next - 2 : next - 1;
  }
}

/** The path of a `file:` URI, with the drive letter always in upper case. */
export function uriToPath(uri: string): string | undefined {
  if (!/^file:/i.test(uri)) return undefined;
  try {
    return fileURLToPath(uri).replace(/^[a-z]:/, (drive) =>
      drive.toUpperCase(),
    );
  } catch {
    return undefined; // `file://host/…` on Linux and macOS, or `%zz`
  }
}
