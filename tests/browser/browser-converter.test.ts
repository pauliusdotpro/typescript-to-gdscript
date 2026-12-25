import { describe, it, expect } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { createBrowserConverter } from '../../src/browser/index.ts';
import { readTypingsBundle } from '../../src/browser/read-typings.ts';
import * as ts from '../../src/typescript/index.ts';
import {
  FIXTURES_EXPECTING_DIAGNOSTICS,
  isProblemDiagnostic,
  listFixtures,
  normalize,
} from '../converter/fixture-harness.js';
import { startWasmCompiler } from './wasm-compiler.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const FIXTURES_DIR = join(ROOT, 'tests', 'fixtures', 'ts-to-gd');

/**
 * Fixtures that need a second file: an import, a `*.gd.d.ts` mirror, or
 * a script class another fixture declares. The playground converts one
 * file, so these stay covered by the Node harness only.
 */
const MULTI_FILE_FIXTURES = new Set<string>([
  'extends-path', // extends a script by res:// path declared elsewhere
  'merged-namespaces', // needs its merged-namespaces.gd.d.ts mirror
  'super-global-child', // extends SuperScriptParent, declared in another fixture
  'super-preload-child', // extends a script by res:// path declared elsewhere
  'super-script-child', // imports ./super-script-parent.ts
  // These import each other.
  'module-combat',
  'module-numbers',
  'module-user',
]);

await startWasmCompiler();
const bundle = readTypingsBundle(join(ROOT, 'typings'));
const converter = createBrowserConverter(bundle);

function render(
  diagnostics: ReturnType<typeof converter.convert>['diagnostics'],
): string {
  return diagnostics
    .map(
      (d) => `[${d.source}/${d.severity}] ${d.message} (${d.line}:${d.column})`,
    )
    .join('\n');
}

const fixtures = listFixtures(FIXTURES_DIR);

describe('browser converter matches the Node fixtures', () => {
  it('skips only fixtures that exist', () => {
    for (const name of MULTI_FILE_FIXTURES) expect(fixtures).toContain(name);
  });

  for (const name of fixtures) {
    if (MULTI_FILE_FIXTURES.has(name)) continue;
    it(name, () => {
      const result = converter.convert(
        readFileSync(join(FIXTURES_DIR, `${name}.ts`), 'utf-8'),
        `/src/${name}.ts`,
      );
      const problems = render(result.diagnostics.filter(isProblemDiagnostic));
      if (FIXTURES_EXPECTING_DIAGNOSTICS.has(name)) {
        expect(problems, `${name} should report a diagnostic`).not.toBe('');
      } else {
        expect(problems, `${name} reported diagnostics`).toBe('');
      }
      expect(normalize(result.code)).toBe(
        normalize(readFileSync(join(FIXTURES_DIR, `${name}.gd`), 'utf-8')),
      );
    });
  }
});

describe('createBrowserConverter', () => {
  // A renamed import is the shape that resolves the module path.
  it('reports a missing import as a diagnostic instead of throwing', () => {
    const result = converter.convert(
      "import { B as C } from './b';\nexport class A {}\n",
    );
    const messages = result.diagnostics
      .filter((d) => d.source === 'ts')
      .map((d) => d.message);
    expect(messages.join('\n')).toMatch(/TS(2792|2307)/);
  });

  it('sees each edit, and only the file it converts', () => {
    const code = (source: string, file?: string) => {
      const result = converter.convert(source, file);
      return [result.code.trim(), render(result.diagnostics)];
    };
    const noErrors = '';
    expect(code('export class A extends Node { x: int = 1 }')).toEqual([
      'class_name A\nextends Node\n\nvar x: int = 1',
      noErrors,
    ]);
    expect(code('export class A { x: Foo }')[1]).toContain('TS2304');
    expect(code('export class A extends Node { x: int = 2 }')).toEqual([
      'class_name A\nextends Node\n\nvar x: int = 2',
      noErrors,
    ]);
    // A file can import one from before.
    expect(
      code(
        "import { A } from './main';\nexport class B extends A { y: int = this.x }",
        '/src/b.ts',
      ),
    ).toEqual(['class_name B\nextends A\n\nvar y: int = self.x', noErrors]);
  });

  it('starts another compiler after a crash', () => {
    const source = 'export class A extends Node {}';
    const expected = converter.convert(source);
    ts.getTypeScript().close();
    expect(() => converter.convert(source)).toThrow();
    expect(converter.convert(source)).toEqual(expected);
  });

  it('rejects a file name that is not an absolute virtual path', () => {
    expect(() => converter.convert('export class A {}', 'main.ts')).toThrow(
      /absolute virtual path: main\.ts/,
    );
  });

  it('reports every diagnostic against the virtual file name', () => {
    const result = converter.convert('export class A { x: Foo }', '/src/a.ts');
    expect(result.diagnostics.length).toBeGreaterThan(0);
    for (const d of result.diagnostics) expect(d.file).toBe('/src/a.ts');
  });

  it('requires the typings index in the bundle', () => {
    const typings = { ...bundle.typings };
    delete typings['/typings/index.d.ts'];
    expect(() => createBrowserConverter({ ...bundle, typings })).toThrow(
      /no \/typings\/index\.d\.ts/,
    );
  });
});

const EXAMPLES_DIR = join(ROOT, 'site', 'src', 'playground', 'examples');

describe('playground examples convert cleanly', () => {
  const examples = existsSync(EXAMPLES_DIR)
    ? readdirSync(EXAMPLES_DIR).filter((f) => f.endsWith('.ts'))
    : [];

  it('has examples', () => {
    expect(examples.length).toBeGreaterThan(0);
  });

  for (const file of examples) {
    it(file, () => {
      const result = converter.convert(
        readFileSync(join(EXAMPLES_DIR, file), 'utf-8'),
        `/src/${file}`,
      );
      expect(render(result.diagnostics), `${file} reported diagnostics`).toBe(
        '',
      );
      expect(result.code.trim()).not.toBe('');
    });
  }
});

// Last, since it changes the compiler.
describe('the WebAssembly compiler', () => {
  it('gives the same messages as the native one', () => {
    const dir = join(ROOT, 'tests', 'fixtures', 'converter-diag');
    const sources = readdirSync(dir)
      .filter((file) => file.endsWith('.ts'))
      .map((file) => [file, readFileSync(join(dir, file), 'utf-8')] as const);
    expect(sources.length).toBeGreaterThan(0);
    const convertAll = () => {
      const fresh = createBrowserConverter(bundle);
      return sources.map(([file, source]) => [
        file,
        fresh.convert(source, `/src/${file}`),
      ]);
    };
    const wasm = convertAll();
    ts.setTypeScriptOptions(undefined);
    expect(wasm).toEqual(convertAll());
  });
});
