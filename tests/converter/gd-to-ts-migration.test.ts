/**
 * GD→TS cases a fixture can't hold: broken input, options, and what the
 * post-pass reports.
 */
import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { resolveRegistry } from '../../src/config/index.ts';
import {
  convertGdToTs,
  type GdToTsOptions,
} from '../../src/converter/gd-to-ts/index.ts';
import { runTsHelpers } from '../../src/converter/gd-to-ts/ts-helpers.ts';

const registry = resolveRegistry();

function convert(lines: string[], options: Partial<GdToTsOptions> = {}) {
  return convertGdToTs({
    source: lines.join('\n') + '\n',
    filePath: '/project/scripts/unit.gd',
    registry,
    ...options,
  });
}

describe('GD → TS: input the parser cannot read', () => {
  it('reports the line instead of dropping the code', () => {
    const { diagnostics } = convert([
      'extends Node',
      'func f():',
      '\tvar a = 1 +',
      '\treturn a',
    ]);
    const errors = diagnostics.filter((d) => d.severity === 'error');
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]!.message).toContain("Can't read this GDScript");
    expect(errors[0]!.line).toBeGreaterThanOrEqual(3);
  });

  it('reports a dictionary pattern gd.match has no spelling for', () => {
    const { diagnostics } = convert([
      'extends Node',
      'func f(d):',
      '\tmatch d:',
      '\t\t{1: var x}: print(x)',
    ]);
    expect(diagnostics.map((d) => [d.severity, d.line])).toEqual([
      ['error', 4],
    ]);
  });
});

describe('GD → TS: relative script paths', () => {
  const base = {
    source: 'extends Node2D\nconst LIMIT = 1\nfunc shared(): pass\n',
    filePath: '/project/scripts/base.gd',
  };
  const lines = [
    'extends "base.gd"',
    'const Other = preload("../other.gd")',
    'const Far = preload("res://far.gd")',
    'func f(): shared()',
  ];

  it('become the res:// path the typings know', () => {
    const { code } = convert(lines, {
      projectSources: [base],
      rootDir: '/project',
    });
    expect(code).toContain('extends preload("res://scripts/base.gd")');
    expect(code).toContain('preload("res://other.gd")');
    expect(code).toContain('preload("res://far.gd")');
    // The members come from the script behind the path.
    expect(code).toContain('this.shared();');
  });

  it('stay as written when the project folder is unknown', () => {
    const { code } = convert(lines, { projectSources: [base] });
    expect(code).toContain('extends preload("base.gd")');
    expect(code).toContain('this.shared();');
  });
});

describe('GD → TS: types of `:=` declarations', () => {
  const lines = [
    'extends Node',
    'func f():',
    '\tvar known := 1',
    '\tvar asked := get_child_count()',
    '\tvar open := maxi(1, 2) if known else max(1, 2.0)',
  ];

  it('leaves markers only when asked to', () => {
    expect(convert(lines).code).not.toContain('/*:=*/');
    const { code } = convert(lines, { markInferredTypes: true });
    expect(code).toContain('let known: int = 1;');
    expect(code).toContain('let asked/*:=*/ = this.get_child_count();');
  });

  /** The converted lines after the post-pass, with what that reported. */
  function filledIn(source: string[]) {
    const dir = mkdtempSync(join(tmpdir(), 'tstogd-inferred-'));
    try {
      const file = join(dir, 'unit.ts');
      const { code } = convert(source, { markInferredTypes: true });
      writeFileSync(file, code);
      const tsConfigPath = join(dir, 'tsconfig.json');
      writeFileSync(
        tsConfigPath,
        JSON.stringify({
          compilerOptions: { noLib: true, strict: true, types: [] },
          include: [join(import.meta.dir, '../../typings'), './*.ts'],
        }),
      );
      const { diagnostics } = runTsHelpers({
        files: [file],
        rootDir: dir,
        tsConfigPath,
        registry,
      });
      return {
        code: readFileSync(file, 'utf-8'),
        reported: diagnostics.map((d) => [d.line, d.message.slice(0, 6)]),
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('fills them in, and reports a number of unknown kind', () => {
    const { code, reported } = filledIn(lines);
    expect(code).toContain('let asked: int = this.get_child_count();');
    expect(code).not.toContain('/*:=*/');
    expect(reported).toEqual([[5, '`open`']]);
  });

  it('tells an int from a float where a vector operator does', () => {
    const { code, reported } = filledIn([
      'extends Node',
      'var cell := Vector2i(16, 16)',
      'var half := cell / 2.0',
      'var twice := cell * 2',
      'var area := 2.0 * cell * 3',
      'func f(x: float, n):',
      '\tvar scaled := cell * x',
      '\tvar other := cell * maxi(1, n)',
    ]);
    expect(code).toContain('half: Vector2 = ');
    expect(code).toContain('twice: Vector2i = ');
    expect(code).toContain('area: Vector2 = ');
    expect(code).toContain('let scaled: Vector2 = ');
    expect(code).toContain('let other: Vector2i = ');
    expect(reported).toEqual([]);
  });
});

describe('GD → TS: the class constructed', () => {
  it('is parenthesised when it is a call', () => {
    // `new load("x")()` would construct `load`.
    const { code } = convert([
      'extends Node',
      'func f(): return load("res://a.gd").new(1)',
    ]);
    expect(code).toContain('new (load("res://a.gd"))(1)');
  });
});
