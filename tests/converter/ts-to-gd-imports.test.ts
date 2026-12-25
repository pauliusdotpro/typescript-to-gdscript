/**
 * TS→GD import-processing tests.
 *
 * Each test sets up a small in-memory project (a temp dir under
 * `os.tmpdir()`), populates it with the source files the scenario
 * needs, builds a TS program over them, and runs `convertTsToGd`
 * against a designated entry. The TS program is necessary so the
 * type checker can resolve cross-file imports the same way a real
 * project run would.
 *
 * `globals.d.ts` provides minimal stubs (`Node`, `int`, `gd`) so the
 * checker doesn't error on the bare `extends Node` references that
 * appear in nearly every fixture.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  mkdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { dirname, join, resolve } from 'path';
import { tmpdir } from 'os';
import { randomBytes } from 'crypto';
import * as ts from '../../src/typescript/index.ts';
import { fileURLToPath } from 'url';
import { convertTsToGd } from '../../src/converter/ts-to-gd/index.ts';
import type { ConvertOptions } from '../../src/converter/ts-to-gd/index.ts';
import { createTsProgram } from '../../src/parser/typescript/index.ts';
import { normalize } from './fixture-harness.ts';

interface Project {
  dir: string;
  /** Write a TS source file relative to the project root. */
  write(relPath: string, content: string): string;
  /** Convert the entry file with all written `.ts` files in scope. */
  convert(
    entryRel: string,
    options?: Partial<ConvertOptions>,
  ): ReturnType<typeof convertTsToGd>;
}

const GLOBALS_STUB =
  'declare const gd: any;\ndeclare type int = number;\ndeclare class Node {}\n';

let project: Project;

beforeEach(() => {
  const dir = join(
    tmpdir(),
    `tstogd-tstogd-imports-${randomBytes(4).toString('hex')}`,
  );
  mkdirSync(dir, { recursive: true });
  // Every scenario relies on `Node` / `int` / `gd` being declared.
  writeFileSync(join(dir, 'globals.d.ts'), GLOBALS_STUB);
  const written: string[] = [join(dir, 'globals.d.ts')];

  project = {
    dir,
    write(relPath, content) {
      const abs = resolve(dir, relPath);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, content);
      if (relPath.endsWith('.ts')) written.push(abs);
      return abs;
    },
    convert(entryRel, options = {}) {
      const program = createTsProgram({ rootDir: dir, files: written });
      return convertTsToGd({
        filePath: resolve(dir, entryRel),
        rootDir: dir,
        tsDir: dir,
        gdDir: dir,
        projectRoot: dir,
        program,
        ...options,
      });
    },
  };
});

afterEach(() => {
  try {
    rmSync(project.dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

describe('TS→GD imports — happy path', () => {
  it('skips non-anonymous + non-renamed imports (already global in GD)', () => {
    project.write('foo.ts', 'export class Foo extends Node {}\n');
    project.write(
      'main.ts',
      "import { Foo } from './foo.ts';\nexport class Main extends Node {\n  fooRef: Foo | null = null;\n}\n",
    );
    const result = project.convert('main.ts');
    expect(normalize(result.code)).toBe(
      normalize('class_name Main\nextends Node\n\nvar fooRef: Foo = null\n'),
    );
  });

  it('emits const + preload for renamed non-anonymous imports', () => {
    project.write('foo.ts', 'export class Foo extends Node {}\n');
    project.write(
      'main.ts',
      "import { Foo as Alias } from './foo.ts';\nexport class Main extends Node {\n  ref: Alias | null = null;\n}\n",
    );
    const result = project.convert('main.ts');
    expect(normalize(result.code)).toBe(
      normalize(
        'class_name Main\nextends Node\n\nconst Alias = preload("res://foo.gd")\n\nvar ref: Alias = null\n',
      ),
    );
  });

  it('emits const + preload for anonymous-class imports (with or without rename)', () => {
    project.write('anonym.ts', 'export class _Anonym extends Node {}\n');
    project.write(
      'main.ts',
      [
        "import { _Anonym } from './anonym.ts';",
        "import { _Anonym as Renamed } from './anonym.ts';",
        'export class Main extends Node {',
        '  a: _Anonym | null = null;',
        '  b: Renamed | null = null;',
        '}',
        '',
      ].join('\n'),
    );
    const result = project.convert('main.ts');
    expect(normalize(result.code)).toBe(
      normalize(
        [
          'class_name Main',
          'extends Node',
          '',
          'const _Anonym = preload("res://anonym.gd")',
          'const Renamed = preload("res://anonym.gd")',
          '',
          'var a: _Anonym = null',
          'var b: Renamed = null',
        ].join('\n'),
      ),
    );
  });

  it('rewrites `extends` of an anonymous import to `extends "res://…"`', () => {
    project.write('base.ts', 'export class _Base extends Node {}\n');
    project.write(
      'derived.ts',
      "import { _Base } from './base.ts';\nexport class Derived extends _Base {}\n",
    );
    const result = project.convert('derived.ts');
    expect(normalize(result.code)).toBe(
      normalize(
        'class_name Derived\nextends "res://base.gd"\n\nconst _Base = preload("res://base.gd")\n',
      ),
    );
  });

  it('emits relative preload paths inside a library', () => {
    project.write('shared/foo.ts', 'export class _Foo extends Node {}\n');
    project.write(
      'shared/nested/main.ts',
      "import { _Foo } from '../foo.ts';\nexport class Main extends Node {}\n",
    );
    const result = project.convert('shared/nested/main.ts', {
      tsDir: resolve(project.dir, 'shared'),
      gdDir: resolve(project.dir, 'dist/godot'),
      lib: true,
    });
    expect(result.code).toContain('const _Foo = preload("../foo.gd")');
  });

  it('maps preload paths through gdSubdir', () => {
    project.write('helpers/util.ts', 'export class _Util extends Node {}\n');
    project.write(
      'main.ts',
      "import { _Util } from './helpers/util.ts';\nexport class Main extends Node {}\n",
    );
    const result = project.convert('main.ts', { gdSubdir: 'gd' });
    expect(result.code, JSON.stringify(result.diagnostics)).toContain(
      'const _Util = preload("res://helpers/gd/util.gd")',
    );
  });

  it('emits relative preload paths between gdSubdir folders in a library', () => {
    project.write(
      'shared/helpers/util.ts',
      'export class _Util extends Node {}\n',
    );
    project.write(
      'shared/main.ts',
      "import { _Util } from './helpers/util.ts';\nexport class Main extends Node {}\n",
    );
    const shared = resolve(project.dir, 'shared');
    const result = project.convert('shared/main.ts', {
      tsDir: shared,
      gdDir: shared,
      gdSubdir: 'gd',
      lib: true,
    });
    expect(result.code, JSON.stringify(result.diagnostics)).toContain(
      'const _Util = preload("../helpers/gd/util.gd")',
    );
  });

  it('maps linked package imports through the package gdSubdir', () => {
    const packageRoot = resolve(project.dir, 'shared-package');
    project.write(
      'shared-package/src/foo.ts',
      'export class _Foo extends Node {}\n',
    );
    const installedPackage = resolve(project.dir, 'app/shared-link');
    mkdirSync(dirname(installedPackage), { recursive: true });
    symlinkSync(
      packageRoot,
      installedPackage,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    project.write(
      'app/src/main.ts',
      "import { _Foo } from '../shared-link/src/foo.ts';\nexport class Main extends Node {}\n",
    );
    const realPackageRoot = realpathSync(packageRoot);

    const result = project.convert('app/src/main.ts', {
      tsDir: resolve(project.dir, 'app/src'),
      gdDir: resolve(project.dir, 'app/scripts'),
      projectRoot: resolve(project.dir, 'app'),
      externalPackages: [
        {
          rootDir: realPackageRoot,
          tsDir: resolve(realPackageRoot, 'src'),
          gdDir: resolve(realPackageRoot, 'src'),
          gdSubdir: 'gd',
          mountName: '@scope/shared',
        },
      ],
    });

    expect(result.code, JSON.stringify(result.diagnostics)).toContain(
      'const _Foo = preload("res://tstogd_modules/@scope/shared/src/gd/foo.gd")',
    );
  });

  it('maps linked package imports through the package tsDir and gdDir', () => {
    const packageRoot = resolve(project.dir, 'shared-package');
    const packageSource = project.write(
      'shared-package/src/foo.ts',
      'export class _Foo extends Node {}\n',
    );
    const installedPackage = resolve(project.dir, 'app/shared-link');
    mkdirSync(dirname(installedPackage), { recursive: true });
    symlinkSync(
      packageRoot,
      installedPackage,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    project.write(
      'app/src/main.ts',
      "import { _Foo } from '../shared-link/src/foo.ts';\nexport class Main extends Node {}\n",
    );
    const realPackageRoot = realpathSync(packageRoot);

    const result = project.convert('app/src/main.ts', {
      tsDir: resolve(project.dir, 'app/src'),
      gdDir: resolve(project.dir, 'app/scripts'),
      projectRoot: resolve(project.dir, 'app'),
      externalPackages: [
        {
          rootDir: realPackageRoot,
          tsDir: resolve(realPackageRoot, 'src'),
          gdDir: resolve(realPackageRoot, 'dist/godot'),
          mountName: '@scope/shared',
        },
      ],
    });

    expect(packageSource).toBe(resolve(packageRoot, 'src/foo.ts'));
    expect(result.code, JSON.stringify(result.diagnostics)).toContain(
      'const _Foo = preload("res://tstogd_modules/@scope/shared/dist/godot/foo.gd")',
    );
  });

  it('does not resolve regular global class imports that need no preload', () => {
    project.write(
      'main.ts',
      "import { SharedClass } from '@scope/shared';\nexport class Main extends Node {}\n",
    );

    const result = project.convert('main.ts');

    expect(result.code).not.toContain('preload(');
    expect(
      result.diagnostics.find((diagnostic) => diagnostic.severity === 'error'),
    ).toBeUndefined();
  });

  it('silently drops whole-statement type-only imports', () => {
    project.write('foo.ts', 'export class _Foo extends Node {}\n');
    project.write(
      'main.ts',
      "import type { _Foo } from './foo.ts';\nexport class Main extends Node {\n  ref: _Foo | null = null;\n}\n",
    );
    const result = project.convert('main.ts');
    expect(normalize(result.code)).toBe(
      normalize('class_name Main\nextends Node\n\nvar ref: _Foo = null\n'),
    );
    expect(
      result.diagnostics.find((d) => d.severity === 'error'),
    ).toBeUndefined();
  });

  it('silently drops per-binding type-only specifiers', () => {
    project.write('foo.ts', 'export class _Foo extends Node {}\n');
    project.write('bar.ts', 'export class _Bar extends Node {}\n');
    project.write(
      'main.ts',
      [
        "import { type _Foo } from './foo.ts';",
        "import { _Bar } from './bar.ts';",
        'export class Main extends Node {',
        '  ref: _Foo | null = null;',
        '  bar: _Bar | null = null;',
        '}',
        '',
      ].join('\n'),
    );
    const result = project.convert('main.ts');
    expect(normalize(result.code)).toBe(
      normalize(
        [
          'class_name Main',
          'extends Node',
          '',
          'const _Bar = preload("res://bar.gd")',
          '',
          'var ref: _Foo = null',
          'var bar: _Bar = null',
        ].join('\n'),
      ),
    );
  });
});

describe('TS→GD imports — errors', () => {
  it('errors when an anonymous import cannot resolve to source', () => {
    project.write(
      'main.ts',
      "import { _Shared } from '@scope/shared';\nexport class Main extends Node {}\n",
    );

    const result = project.convert('main.ts');

    expect(
      result.diagnostics.find(
        (diagnostic) =>
          diagnostic.severity === 'error' &&
          diagnostic.message.includes('must resolve to a TypeScript source'),
      ),
    ).toBeDefined();
  });

  it('errors when a class field name collides with an imported local', () => {
    project.write('foo.ts', 'export class _Foo extends Node {}\n');
    project.write(
      'main.ts',
      "import { _Foo } from './foo.ts';\nexport class Main extends Node {\n  _Foo: int = 0;\n}\n",
    );
    const result = project.convert('main.ts');
    const err = result.diagnostics.find(
      (d) =>
        d.severity === 'error' &&
        d.message.includes('conflicts with an imported class'),
    );
    expect(err, JSON.stringify(result.diagnostics)).toBeDefined();
    // Anchor at the offending field, not the import line.
    expect(err!.line).toBe(3);
  });

  it('errors on default imports', () => {
    project.write('foo.ts', 'export default class Foo extends Node {}\n');
    project.write(
      'main.ts',
      "import Foo from './foo.ts';\nexport class Main extends Node {}\n",
    );
    const result = project.convert('main.ts');
    expect(
      result.diagnostics.find(
        (d) => d.severity === 'error' && d.message.includes('Default imports'),
      ),
    ).toBeDefined();
  });

  it('errors on namespace imports', () => {
    project.write('foo.ts', 'export class Foo extends Node {}\n');
    project.write(
      'main.ts',
      "import * as Ns from './foo.ts';\nexport class Main extends Node {}\n",
    );
    const result = project.convert('main.ts');
    expect(
      result.diagnostics.find(
        (d) =>
          d.severity === 'error' && d.message.includes('Namespace imports'),
      ),
    ).toBeDefined();
  });
});

describe('TS→GD imports — inner-class native enum access', () => {
  it('allows imported preload outer class inner-class enum access and rejects bracketed or local alias receivers', () => {
    const dir = join(
      tmpdir(),
      `tstogd-imports-enum-${randomBytes(4).toString('hex')}`,
    );
    mkdirSync(dir, { recursive: true });
    try {
      const outerPath = join(dir, 'outer.ts');
      const mainPath = join(dir, 'main.ts');
      writeFileSync(
        outerPath,
        [
          'export namespace _Outer {',
          '  export class Helper extends AnimationPlayer {}',
          '}',
          'export class _Outer extends Node {}',
          '',
        ].join('\n'),
      );
      writeFileSync(
        mainPath,
        [
          "import { _Outer } from './outer.ts';",
          'export class Main extends Node {',
          '  test() {',
          '    print(_Outer.Helper.AnimationProcessCallback.ANIMATION_PROCESS_PHYSICS);',
          '    const localOuter = _Outer;',
          '    print(localOuter.Helper.AnimationProcessCallback.ANIMATION_PROCESS_PHYSICS);',
          "    print(_Outer['Helper'].AnimationProcessCallback.ANIMATION_PROCESS_PHYSICS);",
          '  }',
          '}',
          '',
        ].join('\n'),
      );
      const typingsEntry = resolve(
        dirname(fileURLToPath(import.meta.url)),
        '..',
        '..',
        'typings',
        'index.d.ts',
      );
      const program = ts.createProgram([typingsEntry, outerPath, mainPath], {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.Node16,
        moduleResolution: ts.ModuleResolutionKind.Node16,
        allowImportingTsExtensions: true,
        strict: true,
        noEmit: true,
        noLib: true,
        types: [],
      });
      const result = convertTsToGd({
        filePath: mainPath,
        rootDir: dir,
        tsDir: dir,
        gdDir: dir,
        projectRoot: dir,
        program,
      });
      expect(result.code).toContain('const _Outer = preload("res://outer.gd")');
      expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([
        expect.objectContaining({
          line: 6,
          message: expect.stringContaining(
            'Native enum groups require direct dot access',
          ),
        }),
        expect.objectContaining({
          line: 7,
          message: expect.stringContaining(
            'Native enum groups require direct dot access',
          ),
        }),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('TS→GD imports — plain modules', () => {
  const MATH = 'export function half(n: int): int {\n  return n;\n}\n';
  const errors = (result: ReturnType<typeof convertTsToGd>) =>
    result.diagnostics.filter((d) => d.severity === 'error');

  it('goes through a constant named after the file, unless that is taken', () => {
    project.write('math.ts', MATH);
    project.write('other/math.ts', 'export let n = 1;\n');
    project.write(
      'main.ts',
      "import { half as h } from './math.ts';\n" +
        "import { n } from './other/math.ts';\n" +
        'export class Main extends Node {\n  a: int = h(n);\n  _Math2: int = 1;\n}\n',
    );
    const result = project.convert('main.ts');
    expect(errors(result)).toEqual([]);
    expect(normalize(result.code)).toBe(
      normalize(
        'class_name Main\nextends Node\n\n' +
          'const _Math = preload("res://math.gd")\n' +
          'const _Math3 = preload("res://other/math.gd")\n\n' +
          'var a: int = _Math.half(_Math3.n)\nvar _Math2: int = 1\n',
      ),
    );
  });

  it('uses relative paths inside a library', () => {
    project.write('helpers/math.ts', MATH);
    project.write(
      'nodes/main.ts',
      "import * as M from '../helpers/math.ts';\nexport class Main extends Node {\n  a: int = M.half(1);\n}\n",
    );
    const { code } = project.convert('nodes/main.ts', { lib: true });
    expect(code).toContain('const M = preload("../helpers/math.gd")');
    expect(code).toContain('var a: int = M.half(1)');
  });

  it('reaches a module of a linked package', () => {
    const packageRoot = resolve(project.dir, 'shared-package');
    project.write('shared-package/src/math.ts', MATH);
    mkdirSync(resolve(project.dir, 'app'), { recursive: true });
    symlinkSync(
      packageRoot,
      resolve(project.dir, 'app/shared-link'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    project.write(
      'app/src/main.ts',
      "import { half } from '../shared-link/src/math.ts';\nexport class Main extends Node {\n  a: int = half(1);\n}\n",
    );
    const rootDir = realpathSync(packageRoot);
    const { code, diagnostics } = project.convert('app/src/main.ts', {
      tsDir: resolve(project.dir, 'app/src'),
      gdDir: resolve(project.dir, 'app/scripts'),
      projectRoot: resolve(project.dir, 'app'),
      externalPackages: [
        {
          rootDir,
          tsDir: resolve(rootDir, 'src'),
          gdDir: resolve(rootDir, 'gd'),
          mountName: 'shared',
        },
      ],
    });
    expect(code, JSON.stringify(diagnostics)).toContain(
      'const _Math = preload("res://tstogd_modules/shared/gd/math.gd")',
    );
  });

  it('errors on a module used as a value, and outside tsDir', () => {
    project.write('math.ts', MATH);
    project.write(
      'src/main.ts',
      "import * as M from '../math.ts';\nexport class Main extends Node {\n  a = M;\n  b = M['half'];\n}\n",
    );
    const result = project.convert('src/main.ts', {
      tsDir: resolve(project.dir, 'src'),
    });
    expect(errors(result).map((d) => [d.line, d.message])).toEqual([
      [1, expect.stringContaining('is outside tsDir')],
      [3, expect.stringContaining('`M` is a module')],
      [4, expect.stringContaining('`M` is a module')],
    ]);
  });

  it('errors on a member named like the constant of an import', () => {
    project.write('math.ts', 'export enum Mode {\n  A,\n}\n');
    project.write(
      'main.ts',
      "import { Mode } from './math.ts';\nexport class Main extends Node {\n  Mode: int = 1;\n}\n",
    );
    expect(errors(project.convert('main.ts'))[0]?.message).toContain(
      'conflicts with an imported',
    );
  });

  it('follows a file that only re-exports to the declaring script', () => {
    project.write('modes.ts', 'export enum Mode { A, B }\n');
    project.write(
      'unit.ts',
      'export namespace Unit { export enum Kind { X } }\n' +
        'export class Unit extends Node {}\n',
    );
    project.write('anon.ts', 'export class _Anon extends Node {}\n');
    project.write(
      'all.ts',
      "export * from './modes.ts';\n" +
        "export * as Modes from './modes.ts';\n" +
        "export { Unit, Unit as Soldier } from './unit.ts';\n" +
        "export * from './anon.ts';\n",
    );
    project.write(
      'main.ts',
      "import * as All from './all.ts';\n" +
        "import { Modes, Soldier } from './all.ts';\n" +
        'export class Main extends Node {\n' +
        '  a: All.Mode = All.Mode.A;\n' +
        '  b: Modes.Mode = Modes.Mode.B;\n' +
        '  c: All.Unit.Kind = All.Unit.Kind.X;\n' +
        '  d: All.Soldier | null = new All.Unit();\n' +
        '  e: Soldier | null = null;\n' +
        '  f: All._Anon = new All._Anon();\n}\n',
    );
    const result = project.convert('main.ts');
    expect(errors(result)).toEqual([]);
    expect(normalize(result.code)).toBe(
      normalize(
        'class_name Main\nextends Node\n\n' +
          'const Soldier = preload("res://unit.gd")\n' +
          'const _Modes = preload("res://modes.gd")\n' +
          'const _Anon = preload("res://anon.gd")\n\n' +
          'var a: _Modes.Mode = _Modes.Mode.A\n' +
          'var b: _Modes.Mode = _Modes.Mode.B\n' +
          'var c: Unit.Kind = Unit.Kind.X\n' +
          'var d: Unit = Unit.new()\n' +
          'var e: Soldier = null\n' +
          'var f: _Anon = _Anon.new()\n',
      ),
    );
  });

  it('erases a renamed type, module or not', () => {
    project.write('types.ts', 'export interface Shape {\n  size: int;\n}\n');
    project.write(
      'main.ts',
      "import { Shape as S } from './types.ts';\nexport class Main extends Node {\n  s: S | null = null;\n}\n",
    );
    const result = project.convert('main.ts');
    expect(errors(result)).toEqual([]);
    expect(result.code).not.toContain('preload');
  });
});
