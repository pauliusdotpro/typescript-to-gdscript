import { describe, expect, it } from 'bun:test';
import { join } from 'path';
import { COMPILER_OPTIONS } from '../../src/browser/index.ts';
import { convertTsToGd } from '../../src/converter/ts-to-gd/index.ts';
import * as ts from '../../src/typescript/index.ts';

const TYPINGS_INDEX = join(
  import.meta.dirname,
  '../../typings/index.d.ts',
).replace(/\\/g, '/');
const FILE = '/large/a.ts';
const COUNT = 40_000;
const numbers = Array.from({ length: COUNT }, (_, i) => i % 7);

/** Time grows with the size, not with its square: these took 45 s and more. */
describe('a literal with 40,000 elements', () => {
  const cases: [string, string, RegExp][] = [
    [
      'an array of floats',
      `export class A extends Node { tiles: float[] = [${numbers.join(', ')}]; }`,
      /var tiles: Array\[float\] = \[0, 1, 2, /,
    ],
    [
      'the arguments of a call',
      `export class A extends Node { run() { print(${numbers.join(', ')}); } }`,
      /print\(0, 1, 2, /,
    ],
    [
      'the pairs of a dictionary',
      `export class A extends Node { d = gd.dict([${numbers.map((n, i) => `[${i}, ${n}]`).join(', ')}]); }`,
      /\{\s+0: 0,\s+1: 1,/,
    ],
  ];
  it.each(cases)('is converted in seconds: %s', (_, source, expected) => {
    const program = ts.createProgram([TYPINGS_INDEX, FILE], COMPILER_OPTIONS, [
      [FILE, source],
    ]);
    try {
      const start = performance.now();
      const { code, diagnostics } = convertTsToGd({
        filePath: FILE,
        rootDir: '/large',
        program,
      });
      expect(performance.now() - start).toBeLessThan(10_000);
      expect(diagnostics).toEqual([]);
      // Not `toMatch`: that prints all of it.
      expect(expected.test(code)).toBe(true);
    } finally {
      program.dispose();
    }
  });
});
