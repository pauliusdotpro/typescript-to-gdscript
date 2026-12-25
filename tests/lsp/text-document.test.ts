import { describe, expect, it } from 'bun:test';
import { TextDocument, uriToPath } from '../../src/lsp/text-document.ts';

const at = (line: number, character: number) => ({ line, character });

describe('TextDocument', () => {
  it('applies edits one after the other', () => {
    const doc = new TextDocument('file:///a.ts', 1, 'one\r\ntwo\rthree\n😀x');
    doc.update(2, [
      { range: { start: at(1, 0), end: at(1, 3) }, text: '2\n2' },
      { range: { start: at(2, 1), end: at(3, 0) }, text: '' },
      { range: { start: at(3, 2), end: at(3, 3) }, text: 'y' },
    ]);
    expect([doc.version, doc.text]).toEqual([2, 'one\r\n2\n2three\n😀y']);
    doc.update(3, [{ text: 'new' }]);
    expect(doc.text).toBe('new');
  });

  it('keeps to the text with a position outside of it', () => {
    const doc = new TextDocument('file:///a.ts', 1, 'ab\r\ncd');
    expect(
      [at(0, 99), at(1, 99), at(9, 0)].map((p) => doc.offsetAt(p)),
    ).toEqual([2, 6, 6]);
    const range = { start: at(1, 1), end: at(0, 0) };
    doc.update(2, [{ range, text: '!' }]);
    expect(doc.text).toBe('ab\r\nc!d');
  });

  it('finds the same position for each offset, and back', () => {
    const doc = new TextDocument('file:///a.ts', 1, 'a\r\n\r\nbc\n\nd');
    for (const offset of [0, 1, 3, 5, 6, 7, 8, 9, 10]) {
      expect(doc.offsetAt(doc.positionAt(offset))).toBe(offset);
    }
  });

  it('marks from a diagnostic to the end of its line', () => {
    const doc = new TextDocument('file:///a.ts', 1, 'a = b;  \r\n\r\nlast');
    const range = (line: number, column: number) => {
      const { start, end } = doc.rangeFrom(line, column);
      return [start.line, start.character, end.line, end.character];
    };
    expect(range(1, 5)).toEqual([0, 4, 0, 6]);
    expect(range(1, 8)).toEqual([0, 7, 0, 8]); // in the spaces at the end
    expect(range(1, 99)).toEqual([0, 8, 0, 8]);
    expect(range(2, 1)).toEqual([1, 0, 1, 0]);
    expect(range(0, 0)).toEqual([0, 0, 0, 6]); // the file as a whole
    expect(range(99, 1)).toEqual([2, 0, 2, 4]);
  });

  it('counts lines as TypeScript does, and answers as the editor does', () => {
    // U+2028 ends a line for TypeScript only.
    const doc = new TextDocument('file:///a.ts', 1, "'\u2028';\nx");
    expect(doc.rangeFrom(2, 1).start).toEqual(at(0, 2));
    expect(doc.rangeFrom(3, 1).start).toEqual(at(1, 0));
  });
});

describe('uriToPath', () => {
  it.if(process.platform === 'win32')('reads the forms editors use', () => {
    const path = 'C:\\My Games\\ü#1%.ts';
    for (const uri of [
      'file:///c%3A/My%20Games/%C3%BC%231%25.ts',
      'file:///C:/My%20Games/%C3%BC%231%25.ts',
      'file:///c:/My Games/ü%231%25.ts',
      'FILE:///c%3a/My%20Games/%c3%bc%231%25.ts',
    ]) {
      expect([uri, uriToPath(uri)]).toEqual([uri, path]);
    }
    expect(uriToPath('file://server/share/a.ts')).toBe(
      '\\\\server\\share\\a.ts',
    );
  });

  it.if(process.platform !== 'win32')('reads the forms editors use', () => {
    expect(uriToPath('file:///home/%C3%BC/a%20b%23.ts')).toBe(
      '/home/ü/a b#.ts',
    );
    expect(uriToPath('file://server/a.ts')).toBeUndefined();
  });

  it('has no path for anything else', () => {
    for (const uri of ['untitled:a.ts', 'git:/a.ts', 'file:///%zz', '']) {
      expect([uri, uriToPath(uri)]).toEqual([uri, undefined]);
    }
    expect(new TextDocument('untitled:a', 1, '').path).toBeUndefined();
  });
});
