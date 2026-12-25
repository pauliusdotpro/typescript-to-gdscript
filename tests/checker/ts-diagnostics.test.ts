import { describe, it, expect } from 'bun:test';
import { dirname, resolve, join } from 'path';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import * as ts from '../../src/typescript/index.ts';
import { createTsProgram } from '../../src/parser/typescript/index.ts';
import { collectTsDiagnostics } from '../../src/checker/ts-diagnostics.ts';

/** Codes TypeScript itself reports: a filter test needs them to be there. */
function rawCodes(program: ts.Program, file: string): number[] {
  return program.getSemanticDiagnostics(file).map((d) => d.code);
}

describe('collectTsDiagnostics', () => {
  it('reports only `.ts` files under tsDir', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'tstogd-ts-dir-test-'));
    const files = ['src/a.ts', 'src/b.d.ts', 'other/c.ts'].map((f) =>
      join(tmp, f),
    );
    for (const file of files) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, 'export declare const x: Missing;\n');
    }
    try {
      const program = createTsProgram({ rootDir: tmp, files });
      const reported = collectTsDiagnostics(program, join(tmp, 'src'));
      expect(reported.map((d) => [resolve(d.file), d.message])).toEqual([
        [files[0]!, "TS2304: Cannot find name 'Missing'."],
      ]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('filters out noise codes 2434, 2435, 2449', () => {
    // The namespace + class merge that holds enums and inner classes here.
    const tmp = mkdtempSync(join(tmpdir(), 'tstogd-noise-test-'));
    const tsFile = join(tmp, 'merge.ts');
    writeFileSync(
      tsFile,
      [
        'export namespace Foo {',
        '  export const MAX = 5;',
        '  export class Inner extends Foo {}',
        '}',
        'export class Foo {}',
        '',
      ].join('\n'),
    );
    try {
      const program = createTsProgram({ rootDir: tmp, files: [tsFile] });
      const messages = collectTsDiagnostics(program, tmp).map((d) => d.message);
      const noise = [2434, 2435, 2449];
      expect(rawCodes(program, tsFile).sort()).toEqual([2434, 2449]);
      for (const code of noise) {
        expect(messages.join('\n')).not.toContain(`TS${code}:`);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('filters the super-call codes 2377 and 17009', () => {
    // TS demands `super()` in every derived constructor because a JS
    // object does not exist until the base constructor has run. This
    // dialect never runs as JavaScript, and GDScript's `_init` has no
    // such rule, so the requirement is inert here and the two codes it
    // raises must not reach the user.
    const tmp = mkdtempSync(join(tmpdir(), 'tstogd-super-test-'));
    const tsFile = join(tmp, 'derived.ts');
    writeFileSync(
      tsFile,
      [
        'class Base { hp = 0; }',
        'export class Derived extends Base {',
        '  constructor(hp: number) {',
        '    this.hp = hp;',
        '  }',
        '}',
        '',
      ].join('\n'),
    );
    try {
      const program = createTsProgram({ rootDir: tmp, files: [tsFile] });
      const diags = collectTsDiagnostics(program, tmp);
      for (const code of [2377, 17009]) {
        expect(rawCodes(program, tsFile)).toContain(code);
        expect(diags.map((d) => d.message).join('\n')).not.toContain(
          `TS${code}:`,
        );
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  // Every type has the dictionary methods of the typings' `Object`, so
  // TypeScript compares a missing `size` with the method of that name.
  it('takes a missing key that is named like a dictionary method', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'tstogd-object-member-test-'));
    const lines = [
      'type Item = { id: string; size?: int; keys?: string[] };',
      'type Late = { size?: int; id: string };',
      "const a: Item = { id: 'a' };",
      "const b: { items: Item[] } = { items: [{ id: 'b' }] };",
      'declare function make(item: { size?: int }): Item;',
      'make({});',
      "function f(): Item { return { id: 'c' }; }",
      "let d = a; d = { id: 'd' };",
      "const e: Item = { id: 'e', size: 'big' };",
      'const g: Late = { id: 5 };',
      'const h: Late = {};',
      'export { a, b, d, e, f, g, h };',
    ];
    const tsFile = join(tmp, 'items.ts');
    writeFileSync(tsFile, lines.join('\n'));
    writeFileSync(
      join(tmp, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { noLib: true, strict: true, types: [] },
        include: [
          join(import.meta.dir, '../../typings').replaceAll('\\', '/'),
          '*.ts',
        ],
      }),
    );
    try {
      const program = createTsProgram({
        rootDir: tmp,
        files: [],
        tsConfigPath: join(tmp, 'tsconfig.json'),
      });
      expect(
        rawCodes(program, program.getRootFileNames().at(-1)!).length,
      ).toBeGreaterThan(3);
      const reported = collectTsDiagnostics(program, tmp);
      expect(reported.map((d) => lines[d.line - 1])).toEqual(
        lines.slice(8, 11),
      );
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
