import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { convertTsToGd } from '../../src/converter/ts-to-gd/index.ts';
import type { Diagnostic } from '../../src/lsp/protocol.ts';
import { crashingScript, script, TestProject } from '../output/test-project.ts';
import { Editor } from './editor.ts';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'editor');

/** A script with one expression the converter has something to say about. */
const withValue = (name: string, value: string): string =>
  `export class ${name} extends Node {\n  text: String = 'a';\n  other = ${value};\n}\n`;
const BAD = "'b' in [this.text]";
const isBad = (all: Diagnostic[]): boolean =>
  all.some((d) => d.message.includes('`in` on an array'));

const projects: TestProject[] = [];
const editors: Editor[] = [];
function project(config?: Record<string, unknown>): TestProject {
  const made = new TestProject(config);
  projects.push(made);
  return made;
}
async function start(
  ...args: Parameters<typeof Editor.start>
): Promise<Editor> {
  const editor = await Editor.start(...args);
  editors.push(editor);
  return editor;
}
afterEach(async () => {
  for (const editor of editors.splice(0)) await editor.quit();
  for (const made of projects.splice(0)) made.dispose();
});

// A `.ts` with a `.json` of what is expected: part of the message or a regex
// for it, and the severity as ESLint counts (1 = warning, 2 = error).
interface Expected {
  message?: string;
  messageRegex?: string;
  severity: 1 | 2;
}

describe('the diagnostics of each fixture', () => {
  let shared: TestProject;
  let editor: Editor;
  beforeAll(async () => {
    shared = new TestProject();
    editor = await Editor.start(shared);
  });
  afterAll(async () => {
    await editor.quit();
    shared.dispose();
  });

  const names = readdirSync(FIXTURES)
    .filter((f) => f.endsWith('.ts') && !f.startsWith('godot-'))
    .filter((f) => existsSync(join(FIXTURES, f.replace('.ts', '.json'))));
  it('has some', () => expect(names.length).toBeGreaterThan(12));

  it.each(names)('%s', async (name) => {
    const source = readFileSync(join(FIXTURES, name), 'utf-8');
    const expected = JSON.parse(
      readFileSync(join(FIXTURES, name.replace('.ts', '.json')), 'utf-8'),
    ) as Expected[];
    const file = `src/${name}`;
    shared.write(file, source);
    editor.filesChanged(file);
    const shown = await editor.after(file, () => editor.open(file));
    editor.close(file);

    // What only Godot reports isn't there: it is off in this project.
    const converted = convertTsToGd({
      filePath: shared.path(file),
      rootDir: shared.path('src'),
      tsConfigPath: shared.path('tsconfig.json'),
    }).diagnostics.filter((d) => d.severity !== 'info');
    expect(shown.map((d) => [d.code, d.severity, d.source, d.message])).toEqual(
      converted.map((d) => [
        d.severity === 'type-error' ? 90001 : 90000,
        d.severity === 'warning' ? 2 : 1,
        'tstogd',
        d.message,
      ]),
    );
    const matches = ({ message, messageRegex }: Expected): boolean =>
      converted.some((d) =>
        messageRegex
          ? new RegExp(messageRegex).test(d.message)
          : d.message.includes(message!),
      );
    if (expected.length > 0) expect(expected.some(matches)).toBe(true);
    else expect(shown).toEqual([]);
  });
});

describe('unsaved text', () => {
  it('is what gets checked, not the file', async () => {
    const p = project();
    p.write('src/a.ts', withValue('A', '1'));
    const editor = await start(p);
    expect(
      await editor.after('src/a.ts', () => editor.open('src/a.ts')),
    ).toEqual([]);
    editor.change('src/a.ts', withValue('A', BAD));
    const [found] = await editor.shown('src/a.ts', isBad);
    expect(found!.range.start).toEqual({ line: 2, character: 10 });
    editor.change('src/a.ts', withValue('A', '2'));
    await editor.shown('src/a.ts', (all) => all.length === 0);
    // Nothing of it was written anywhere.
    expect(p.files().filter((f) => !f.startsWith('src/'))).toEqual([
      'project.godot',
      'tsconfig.json',
      'tstogd.json',
    ]);
  });

  it('counts columns in UTF-16 units, through partial edits', async () => {
    const p = project();
    const editor = await start(p, { args: ['--typescript-errors'] });
    const line = `  s = ['😀é', this.t in [1], nope];`;
    editor.open(
      'src/a.ts',
      `export class A extends Node {\r\n  t = 1;\r\n  s = [];\r\n}\r\n`,
    );
    const at = (character: number) => ({ line: 2, character });
    editor.change('src/a.ts', [
      {
        range: { start: at(7), end: at(7) },
        text: "'😀', this.t in [1], nope",
      },
      { range: { start: at(10), end: at(10) }, text: 'é' },
    ]);
    const shown = await editor.shown('src/a.ts', isBad);
    const starts = Object.fromEntries(
      shown.map((d) => [d.code, d.range.start.character]),
    );
    expect(starts[90000]).toBe(line.indexOf('this.t'));
    expect(starts[2304]).toBe(line.indexOf('nope'));
    // To the end of the line, without its "\r\n".
    expect(shown.map((d) => d.range.end)).toEqual(
      shown.map(() => at(line.length)),
    );
  });

  it('of a script changes what the others that are open show', async () => {
    const p = project();
    const user = `import { A } from './a';\nexport class B extends Node {\n  a = new A();\n  c = str(this.a.hp);\n}\n`;
    const source = (hp: string): string =>
      `export class A extends Node {\n  ${hp};\n  run(): void {\n    print(1);\n  }\n}\n`;
    p.write('src/a.ts', source('hp: int = 1'));
    p.write('src/b.ts', user);
    const editor = await start(p);
    editor.open('src/b.ts');
    editor.open('src/a.ts');
    await editor.shown('src/b.ts', (all) => all.length === 0);
    await editor.shown('src/a.ts', (all) => all.length === 0);
    editor.change('src/a.ts', source('hp?: int = 1'));
    const [error] = await editor.shown('src/b.ts', (all) => all.length > 0);
    expect(error!.code).toBe(90001);

    // A change nobody else can see doesn't check them again.
    const count = editor.published.get('src/b.ts')!.length;
    await editor.after('src/a.ts', () =>
      editor.change('src/a.ts', source('hp?: int = 1').replace('(1)', '(2)')),
    );
    await editor.after('src/a.ts', () =>
      editor.change('src/a.ts', source('hp?: int = 1').replace('(1)', '(3)')),
    );
    expect(editor.published.get('src/b.ts')!.length).toBe(count);

    // Closed without saving: the file counts again.
    editor.close('src/a.ts');
    await editor.shown('src/b.ts', (all) => all.length === 0);
    expect(editor.published.get('src/a.ts')!.at(-1)).toEqual([]);
  });

  it('of a file that is on no disk yet is checked, too', async () => {
    const p = project();
    const editor = await start(p);
    editor.open('src/new.ts', withValue('New', BAD));
    await editor.shown('src/new.ts', isBad);
  });
});

describe('scope', () => {
  it('is what `convert` converts', async () => {
    const p = project({ exclude: ['src/skip/**'] });
    const editor = await start(p, { pulls: true });
    const bad = withValue('A', BAD);
    for (const name of [
      'src/types/global.d.ts',
      'src/component.gd.d.ts',
      'src/skip/a.ts',
      'other/a.ts',
      'src/a.tsx',
    ]) {
      editor.open(name, bad);
      expect([name, await editor.pull(name)]).toEqual([name, []]);
    }
    editor.open('src/a.ts', bad);
    expect(isBad(await editor.pull('src/a.ts'))).toBe(true);
  });

  it('leaves files without a tstogd.json and other schemes alone', async () => {
    const p = project();
    p.delete('tstogd.json');
    const editor = await start(p, { pulls: true });
    editor.open('src/a.ts', withValue('A', BAD));
    expect(await editor.pull('src/a.ts')).toEqual([]);
    const textDocument = {
      uri: 'untitled:Untitled-1',
      version: 1,
      languageId: 'typescript',
      text: withValue('A', BAD),
    };
    editor.notify('textDocument/didOpen', { textDocument });
    const params = { textDocument: { uri: textDocument.uri } };
    const report = await editor.request('textDocument/diagnostic', params);
    expect(report.items).toEqual([]);
  });

  it('covers several projects at once, each with its own settings', async () => {
    const p = project();
    p.delete('tstogd.json', 'tsconfig.json');
    const tsconfig = new TestProject();
    projects.push(tsconfig);
    for (const [name, dir] of [
      ['one', 'src'],
      ['two', 'ts'],
    ]) {
      p.write(`games/${name}/tstogd.json`, JSON.stringify({ tsDir: dir }));
      p.write(
        `games/${name}/tsconfig.json`,
        tsconfig.read('tsconfig.json').replaceAll('src/', `${dir}/`),
      );
      p.write(
        `games/${name}/${dir}/a.ts`,
        `export class A extends Node { ${name}: int = 1; }`,
      );
    }
    const editor = await start(p, { args: ['--typescript-errors'] });
    const user = (member: string): string =>
      `import { A } from './a';\nexport class B extends Node { x = new A().${member}; }`;
    editor.open('games/one/src/b.ts', user('one'));
    editor.open('games/two/ts/b.ts', user('one'));
    // Not in the source folder of its project.
    editor.open('games/two/src/b.ts', user('nope'));
    const [error] = await editor.shown(
      'games/two/ts/b.ts',
      (a) => a.length > 0,
    );
    expect(error).toMatchObject({ code: 2339, source: 'ts' });
    await editor.shown('games/one/src/b.ts', (all) => all.length === 0);
    expect(editor.published.has('games/two/src/b.ts')).toBe(false);
  });
});

describe("TypeScript's own errors", () => {
  const source = [
    'export namespace Foo {',
    '  export enum State { IDLE }',
    '}',
    'export class Foo extends Node {',
    '  item: { id: String; size?: int } = { id: "a" };',
    '  wrong: int = "text";',
    '  state = Foo.State.IDLE;',
    '  constructor() { this.wrong = 1; }',
    '}',
    '',
  ].join('\n');

  it('are left to the editor, unless it has none', async () => {
    const p = project();
    const editor = await start(p, { pulls: true });
    editor.open('src/foo.ts', source);
    expect(
      (await editor.pull('src/foo.ts')).filter((d) => d.source === 'ts'),
    ).toEqual([]);
    const other = await start(p, {
      pulls: true,
      args: ['--typescript-errors'],
    });
    other.open('src/foo.ts', source);
    const shown = await other.pull('src/foo.ts');
    // Without those that mean nothing here.
    expect(shown.filter((d) => d.source === 'ts')).toMatchObject([
      { code: 2322, range: { start: { line: 5, character: 2 } } },
    ]);
    expect(shown[0]!.message).not.toContain('TS2322');
  });

  it('that mean nothing here can be asked for, to hide them', async () => {
    const p = project();
    const editor = await start(p);
    editor.open('src/foo.ts', source);
    editor.open('other/foo.ts', source);
    const noise = (name: string) =>
      editor.request('tstogd/typescriptNoise', {
        textDocument: { uri: editor.uri(name) },
      });
    const found = (await noise('src/foo.ts')) as { code: number }[];
    const codes = found.map((n) => n.code);
    expect(codes).toContain(2322); // `size`, but not the wrong `int`
    expect(codes).toContain(2434);
    expect(codes).toContain(17009);
    expect(found.filter((n) => n.code === 2322)).toEqual([
      { code: 2322, line: 4, character: 2 },
    ] as never);
    expect(await noise('other/foo.ts')).toEqual([]);
    expect(await noise('src/unknown.ts')).toEqual([]);
  });
});

describe('changes on disk', () => {
  it('to typings, other scripts and settings count at once', async () => {
    const p = project();
    const text =
      "import { E } from './e';\nexport class A extends Node {\n  x = Extra + new E().hp;\n}\n";
    p.write('src/a.ts', text);
    const editor = await start(p, { args: ['--typescript-errors'] });
    const codes = (all: Diagnostic[]): number[] => all.map((d) => d.code);
    editor.open('src/a.ts');
    await editor.shown('src/a.ts', (all) => codes(all).includes(2304));
    p.write('types/extra.d.ts', 'declare const Extra: int;');
    p.write('src/e.ts', 'export class E extends Node { hp: int = 1; }');
    editor.filesChanged('types/extra.d.ts', 'src/e.ts');
    await editor.shown('src/a.ts', (all) => all.length === 0);

    p.write('tstogd.json', JSON.stringify({ tsDir: 'elsewhere' }));
    editor.change('src/a.ts', withValue('A', BAD));
    await editor.shown('src/a.ts', isBad);
    editor.filesChanged('tstogd.json');
    await editor.shown('src/a.ts', (all) => all.length === 0);
    p.write('tstogd.json', JSON.stringify({ tsDir: 'src' }));
    editor.filesChanged('tstogd.json');
    await editor.shown('src/a.ts', isBad);
  });

  it('are looked for after a save when the editor has no file events', async () => {
    const p = project();
    p.write('src/a.ts', 'export class A extends Node {\n  x = Extra;\n}\n');
    const editor = await start(p, {
      args: ['--typescript-errors'],
      watches: false,
    });
    editor.open('src/a.ts');
    await editor.shown('src/a.ts', (all) => all[0]?.code === 2304);
    p.write('types/extra.d.ts', 'declare const Extra: int;');
    editor.save('src/a.ts', p.read('src/a.ts'));
    await editor.shown('src/a.ts', (all) => all.length === 0);
  });

  it('asks for the file events it needs', async () => {
    const editor = await start(project());
    const { params } = await editor.until(() =>
      editor.messages.find((m) => m.method === 'client/registerCapability'),
    );
    const [{ method, registerOptions }] = params.registrations;
    expect(method).toBe('workspace/didChangeWatchedFiles');
    const patterns = registerOptions.watchers.map((w: any) => w.globPattern);
    const events = (name: string): boolean =>
      patterns.some((pattern: string) => new Bun.Glob(pattern).match(name));
    for (const name of [
      'tstogd.json',
      'games/a/tstogd.json',
      'tsconfig.json',
      'src/a.gd.d.ts',
      'scripts/a.gd',
    ]) {
      expect([name, events(name)]).toEqual([name, true]);
    }
  });
});

describe('problems', () => {
  it('with the settings are told once, and end when they are fixed', async () => {
    const p = project({ gdDir: undefined, gdSubdir: '.gd' });
    const editor = await start(p);
    editor.open('src/a.ts', withValue('A', BAD));
    await editor.until(() => editor.logs('showMessage').includes('gdSubdir'));
    editor.change('src/a.ts', withValue('A', `1 + (${BAD})`));
    p.write('tstogd.json', '{ "tsDir": "src" }');
    editor.filesChanged('tstogd.json');
    await editor.shown('src/a.ts', isBad);
    p.write('tsconfig.json', '{ "extends": "./gone.json" }');
    editor.filesChanged('tsconfig.json');
    await editor.until(() => editor.logs('showMessage').includes('gone.json'));
    expect(editor.logs('showMessage').split('\n')).toHaveLength(2);
  });

  it('of the converter with a script stay with that script', async () => {
    const p = project();
    const editor = await start(p);
    editor.open('src/a.ts', crashingScript('A'));
    const [crash] = await editor.shown('src/a.ts', (all) => all.length > 0);
    expect(crash!.message).toContain('The converter crashed on this file');
    editor.open('src/b.ts', withValue('B', BAD));
    await editor.shown('src/b.ts', isBad);
    editor.change('src/a.ts', script('A'));
    await editor.shown('src/a.ts', (all) => all.length === 0);
  });
});

describe('asking for diagnostics', () => {
  it('is what a client that can does, and gets nothing sent', async () => {
    const p = project();
    const editor = await start(p, { pulls: true });
    expect(editor.messages[0]!.result.capabilities).toMatchObject({
      positionEncoding: 'utf-16',
      diagnosticProvider: { interFileDependencies: true },
    });
    editor.open('src/a.ts', withValue('A', BAD));
    const uri = editor.uri('src/a.ts');
    const ask = (previousResultId?: string) =>
      editor.request('textDocument/diagnostic', {
        textDocument: { uri },
        previousResultId,
      });
    const first = await ask();
    expect(first.kind).toBe('full');
    expect(isBad(first.items)).toBe(true);
    const { resultId } = first;
    expect(await ask(resultId)).toEqual({ kind: 'unchanged', resultId });
    editor.change('src/a.ts', withValue('A', '1'));
    expect((await ask(resultId)).items).toEqual([]);
    expect(editor.published.size).toBe(0);
  });

  it('answers for the newest text, and can be cancelled', async () => {
    const p = project();
    const editor = await start(p, { pulls: true });
    editor.open('src/a.ts', withValue('A', '1'));
    const params = { textDocument: { uri: editor.uri('src/a.ts') } };
    const asked = editor.startRequest('textDocument/diagnostic', params);
    editor.notify('$/cancelRequest', { id: asked.id });
    expect((await asked.answer).error?.code).toBe(-32800);
    editor.change('src/a.ts', withValue('A', '2'));
    const second = editor.startRequest('textDocument/diagnostic', params);
    editor.change('src/a.ts', withValue('A', BAD));
    expect(isBad((await second.answer).result.items)).toBe(true);
  });

  it('is asked for again when files change on disk', async () => {
    const p = project();
    p.write('src/a.ts', 'export class A extends Node {\n  x = Extra;\n}\n');
    const editor = await start(p, {
      pulls: true,
      args: ['--typescript-errors'],
    });
    editor.open('src/a.ts');
    expect(await editor.pull('src/a.ts')).toHaveLength(1);
    p.write('types/extra.d.ts', 'declare const Extra: int;');
    editor.filesChanged('types/extra.d.ts');
    await editor.until(() =>
      editor.messages.some((m) => m.method === 'workspace/diagnostic/refresh'),
    );
    expect(await editor.pull('src/a.ts')).toEqual([]);
  });

  it('sees an edit in another open script', async () => {
    const p = project();
    const editor = await start(p, { pulls: true });
    const source = (value: string): string =>
      `export class A extends Node {\n  hp = ${value};\n}\n`;
    editor.open('src/a.ts', source('1'));
    editor.open(
      'src/b.ts',
      `import { A } from './a';\nexport class B extends Node {\n  a = new A();\n  c = str(this.a.hp);\n}\n`,
    );
    expect(await editor.pull('src/b.ts')).toEqual([]);
    editor.change('src/a.ts', source('1 as int | undefined'));
    expect(await editor.pull('src/b.ts')).toHaveLength(1);
  });
});
