import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import { hashText } from '../../src/output/manifest.ts';
import {
  matchSources,
  type KnownOutput,
  type MatchOptions,
} from '../../src/output/match-sources.ts';
import { similarity } from '../../src/output/similarity.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tstogd-match-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const body = (name: string, words: string): string =>
  `export class ${name} extends Node {\n  ${words
    .split(' ')
    .map((word) => `${word}: int = 1;`)
    .join('\n  ')}\n}\n`;
const WALKER = 'speed legs stride tempo';
const SHOP = 'price stock owner open_hours';

/** What was converted before, by file name. */
let before: Record<string, string>;

/** Which file the output of each script goes to, with these files now. */
function match(
  now: Record<string, string>,
  options: {
    changed?: string[];
    isNew?: string[];
    isUnused?: string[];
  } = {},
) {
  const path = (name: string): string => join(dir, `${name}.ts`);
  const outputs = Object.entries(before).map(
    ([name, text]): KnownOutput & { text: string } => ({
      text,
      gdPath: join(dir, 'gd', `${name}.gd`),
      entry: {
        tsPath: path(name),
        className: /class (\w+)/.exec(text)![1],
        tsHash: hashText(text),
        gdHash: '',
      },
    }),
  );
  for (const [name, text] of Object.entries(now)) {
    writeFileSync(path(name), text);
  }
  const has =
    (names: string[] = []): MatchOptions<KnownOutput>['isNew'] =>
    (file) =>
      names.includes(basename(file, '.ts'));
  const result = matchSources({
    outputs,
    sources: Object.keys(now).map(path),
    changed: options.changed && new Set(options.changed.map(path)),
    isNew: has(options.isNew),
    isUnused: has(options.isUnused),
    readOutput: ({ text }) => text,
  });
  const nameOf = ({ gdPath }: KnownOutput): string => basename(gdPath, '.gd');
  return {
    to: Object.fromEntries(
      [...result.matched].map(([output, file]) => [
        nameOf(output),
        basename(file, '.ts'),
      ]),
    ),
    guessed: [...result.guessed].map(nameOf),
    lost: result.lost.map(nameOf),
    unclear: result.unclear.map(({ output }) => nameOf(output)),
    copies: result.copies.map((file) => basename(file, '.ts')),
  };
}

describe('matchSources', () => {
  const a = body('A', WALKER);
  const b = body('B', SHOP);
  beforeEach(() => {
    before = { a, b };
  });

  it('keeps edited files and follows moved ones', () => {
    const edited = body('A', `${WALKER} more`);
    expect(match({ a: edited, b }).to).toEqual({ a: 'a', b: 'b' });
    rmSync(join(dir, 'a.ts'));
    expect(match({ c: edited, b }).to).toEqual({ a: 'c', b: 'b' });
    rmSync(join(dir, 'c.ts'));
    expect(match({ a: b, b: a }).to).toEqual({ a: 'b', b: 'a' });
  });

  it('keeps a file whose class was renamed', () => {
    const result = match({ a: body('Renamed', WALKER), b });
    expect(result.to).toEqual({ a: 'a', b: 'b' });
    expect(result.unclear).toEqual([]);
  });

  it('gives the place to the script that came there', () => {
    const result = match({ b: a });
    expect(result.to).toEqual({ a: 'b' });
    expect(result.lost).toEqual(['b']);
  });

  it('does not give that place to the script that was there, either', () => {
    // `watch` heard of a deleted and a new `b.ts`.
    const result = match({ b: a }, { changed: ['b'], isNew: ['b'] });
    expect(result.to).toEqual({ a: 'b' });
    expect(result.lost).toEqual(['b']);
  });

  it('looks at files without an event when a script is missing', () => {
    // b -> c, then a -> b. The event for `b` has not come yet.
    const result = match({ b: a, c: b }, { changed: ['c'], isNew: ['c'] });
    expect(result.to).toEqual({ a: 'b', b: 'c' });
    expect(result.guessed).toEqual([]);
  });

  it('marks what it goes by similar words for', () => {
    const result = match({ c: body('C', WALKER), b });
    expect(result.to).toEqual({ a: 'c', b: 'b' });
    expect(result.guessed).toEqual(['a']);
  });

  it('takes no unlike or equally alike file', () => {
    expect(match({ c: body('C', SHOP), b }).lost).toEqual(['a']);
    const twins = { c: body('C', WALKER), d: body('D', WALKER), b };
    expect(match(twins).lost).toEqual(['a']);
  });

  it('takes a converted file only when it just appeared', () => {
    before = { a, b, c: body('C', WALKER) };
    const now = { b, c: before.c };
    expect(match(now).lost).toEqual(['a']);
    // No UID yet, but it may have been there for years.
    expect(match(now, { isUnused: ['c'] }).lost).toEqual(['a']);
    expect(match(now, { isNew: ['c'] }).to).toMatchObject({ a: 'c' });
  });

  it('names a file that became a copy of another', () => {
    expect(match({ a: b, b }).copies).toEqual(['a']);
  });
});

describe('similarity', () => {
  it('ignores class names, imports and the words of the languages', () => {
    const gd =
      'class_name Enemy\nextends Node\n\nvar health: int = 3\n\nfunc hit(amount: int) -> void:\n\tself.health -= amount\n';
    const ts =
      "import { X } from './some/where';\nexport class Foe extends Node {\n  health: int = 3;\n  hit(amount: int): void {\n    this.health -= amount;\n  }\n}\n";
    expect(similarity(gd, ts, ['Enemy', 'Foe'])).toBe(1);
    const other = 'export class Foe extends Node {\n  open(): void {}\n}\n';
    expect(similarity(gd, other, ['Enemy', 'Foe'])).toBeLessThan(0.5);
    expect(similarity('extends Node\n', other, [])).toBeLessThan(0.7);
  });
});
