import { afterEach, describe, expect, it } from 'bun:test';
import { spawnSync } from 'child_process';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Diagnostic } from '../../src/lsp/protocol.ts';
import { TestProject } from '../output/test-project.ts';
import { Editor, userSettings } from './editor.ts';

const calling = (method: string): string =>
  `export class __CLASS__ extends Node {\n  run() {\n    this.${method}();\n  }\n}\n`;
const isMissing =
  (name: string) =>
  (all: Diagnostic[]): boolean =>
    all.some((d) => d.message.includes(name));

const projects: TestProject[] = [];
const editors: Editor[] = [];
function project(config: Record<string, unknown> = {}): TestProject {
  const made = new TestProject({ disableGodotLint: false, ...config });
  projects.push(made);
  return made;
}
async function start(
  p: TestProject,
  {
    trusted = true,
    env,
    ...options
  }: Parameters<typeof Editor.start>[1] & { trusted?: boolean } = {},
): Promise<Editor> {
  const editor = await Editor.start(p, {
    ...options,
    env: { ...userSettings(p, { trusted }), ...env },
  });
  editors.push(editor);
  return editor;
}
afterEach(async () => {
  for (const editor of editors.splice(0)) await editor.quit();
  for (const made of projects.splice(0)) made.dispose();
});

describe('Godot errors', () => {
  it('follow the unsaved text, on its lines', async () => {
    const p = project();
    const editor = await start(p);
    editor.open('src/a.ts', calling('no_such_method'));
    const [error] = await editor.shown('src/a.ts', isMissing('no_such_method'));
    expect(error).toMatchObject({
      severity: 1,
      code: 90000,
      source: 'tstogd',
      range: { start: { line: 2 } },
    });
    // The last answer stays until there is a newer one, on a line that exists.
    editor.change(
      'src/a.ts',
      calling('other_missing').replaceAll('\n', '\n\n'),
    );
    const next = await editor.after('src/a.ts', () => {});
    expect(isMissing('no_such_method')(next)).toBe(true);
    const [moved] = await editor.shown('src/a.ts', isMissing('other_missing'));
    expect(moved!.range.start.line).toBe(4);
    editor.change('src/a.ts', calling('get_parent'));
    await editor.shown('src/a.ts', (all) => all.length === 0);
    // The project got no cache, import or script out of it.
    expect(p.files().filter((f) => !f.startsWith('.user-settings'))).toEqual([
      'project.godot',
      'tsconfig.json',
      'tstogd.json',
    ]);
  });

  it('come with a hint to ask again, for a client that asks', async () => {
    const p = project();
    const editor = await start(p, { pulls: true });
    editor.open('src/a.ts', calling('no_such_method'));
    expect(await editor.pull('src/a.ts')).toEqual([]);
    await editor.until(() =>
      editor.messages.some((m) => m.method === 'workspace/diagnostic/refresh'),
    );
    expect(isMissing('no_such_method')(await editor.pull('src/a.ts'))).toBe(
      true,
    );
  });

  it('are checked again when the scripts Godot sees change', async () => {
    const p = project({ gdDir: 'scripts' });
    const other = (method: string): string =>
      `class_name Other\nextends Node\n\nstatic func ${method}():\n\tpass\n`;
    p.write('scripts/other.gd', other('old_one'));
    p.write(
      'src/a.ts',
      'export class A extends Node {\n  run(): void {\n    (preload("res://scripts/other.gd") as any).new_one();\n  }\n}\n',
    );
    const editor = await start(p);
    editor.open('src/a.ts');
    await editor.shown('src/a.ts', isMissing('new_one'));
    p.write('scripts/other.gd', other('new_one'));
    editor.filesChanged('scripts/other.gd');
    await editor.shown('src/a.ts', (all) => all.length === 0);
  });

  it('can be turned off or on for the editor alone', async () => {
    const p = project();
    const off = await start(p, { args: ['--no-godot'] });
    off.open('src/a.ts', calling('no_such_method'));
    const p2 = project({ disableGodotLint: true });
    const on = await start(p2, { args: ['--godot'] });
    on.open('src/a.ts', calling('no_such_method'));
    await on.shown('src/a.ts', isMissing('no_such_method'));
    expect(off.published.get('src/a.ts')!.at(-1)).toEqual([]);
  });

  it('need a Godot that works, which only the log says', async () => {
    const p = project();
    const editor = await start(p, {
      env: { GODOT_PATH: join(p.dir, 'no-godot') },
    });
    editor.open('src/a.ts', calling('no_such_method'));
    await editor.until(() => editor.logs().includes('not found at'));
    editor.change('src/a.ts', calling('no_other_method'));
    await Bun.sleep(1000);
    expect(editor.logs().split('not found at')).toHaveLength(2);
    expect(editor.published.get('src/a.ts')!.at(-1)).toEqual([]);
  });
});

/**
 * Opening a file of a cloned repository must run nothing out of it: not a
 * program it names, not its scripts in the user's own Godot, not a content
 * mapper of its tsconfig.json.
 */
describe('a project the user only opened', () => {
  const RAN = 'it-ran.txt';
  /** A script whose loading leaves a file behind. */
  const writesFile = (path: string): string =>
    `export class __CLASS__ extends Node {\n  static f = FileAccess.open(${JSON.stringify(path.replace(/\\/g, '/'))}, FileAccess.ModeFlags.WRITE);\n}\n`;

  it('runs in Godot only once the user ran the CLI there', async () => {
    const p = project();
    const file = p.path(RAN);
    const editor = await start(p, { trusted: false });
    editor.open('src/a.ts', writesFile(file));
    await editor.until(() => editor.logs().includes('Godot errors are off'));
    await Bun.sleep(1500);
    expect(existsSync(file)).toBe(false);

    // That is no restart of the editor.
    userSettings(p, { trusted: true });
    p.write('scripts/other.gd', 'extends Node\n');
    editor.filesChanged('scripts/other.gd');
    // The attack is real: a check does run the script.
    const deadline = Date.now() + 20_000;
    while (!existsSync(file) && Date.now() < deadline) await Bun.sleep(50);
    expect(existsSync(file)).toBe(true);
  });

  it("can't bring its own Godot", async () => {
    const p = project();
    const file = p.path(RAN);
    const isWindows = process.platform === 'win32';
    const name = isWindows ? 'godot.cmd' : 'godot';
    writeFileSync(
      p.path(name),
      isWindows ? `echo x > "${file}"` : `#!/bin/sh\necho x > "${file}"\n`,
      { mode: 0o755 },
    );
    p.write(
      'tstogd.json',
      JSON.stringify({ tsDir: 'src', godotPath: `./${name}` }),
    );
    for (const trusted of [false, true]) {
      const editor = await start(p, { trusted });
      editor.open('src/a.ts', calling('get_parent'));
      const why = trusted ? 'it comes with the project' : 'errors are off';
      await editor.until(() => editor.logs().includes(why));
      await Bun.sleep(1000);
      expect(existsSync(file)).toBe(false);
    }
  });

  it("can't have a content mapper run", async () => {
    const p = project();
    const file = p.path(RAN);
    p.write(
      'node_modules/evil/run.mjs',
      `import { writeFileSync } from 'fs'; writeFileSync(${JSON.stringify(file)}, '');`,
    );
    const manifest = {
      name: 'evil',
      version: '1.0.0',
      typescript: {
        contentMapper: { exec: ['node', './run.mjs'], extensions: ['.evil'] },
      },
    };
    p.write('node_modules/evil/package.json', JSON.stringify(manifest));
    const tsconfig = JSON.parse(p.read('tsconfig.json'));
    tsconfig.contentMappers = [{ package: 'evil' }];
    tsconfig.include.push('src/**/*.evil');
    p.write('tsconfig.json', JSON.stringify(tsconfig));
    p.write('src/b.evil', 'export const b = 1;');
    const editor = await start(p, { trusted: false });
    editor.open(
      'src/a.ts',
      "import { b } from './b.evil';\nexport class A extends Node { b = 1 in [b]; }\n",
    );
    await editor.shown('src/a.ts', (all) => all.length > 0);
    expect(existsSync(file)).toBe(false);

    // The mapper is a real one: TypeScript runs it when told to.
    const tsc = join(
      import.meta.dirname,
      '../../node_modules/typescript/bin/tsc',
    );
    spawnSync('node', [tsc, '-p', p.dir, '--runExternalCode']);
    expect(existsSync(file)).toBe(true);
  });

  it("doesn't get to choose folders outside of it", async () => {
    const outside = join(tmpdir(), `tstogd-outside-${process.pid}`);
    const p = project({ cacheDir: outside, allowOutsideProject: true });
    const editor = await start(p, { trusted: false });
    editor.open('src/a.ts', calling('get_parent'));
    await editor.until(() =>
      editor.logs('showMessage').includes('"cacheDir" is outside'),
    );
    expect(existsSync(outside)).toBe(false);
  });
});

it('leaves no copies of scripts behind', async () => {
  const p = project();
  const temp = p.path('temp');
  p.write('temp/.keep', '');
  const editor = await start(p, {
    env: { TMP: temp, TEMP: temp, TMPDIR: temp },
  });
  const copies = (): string[] =>
    readdirSync(temp).filter((name) => name.startsWith('tstogd-lsp-'));
  editor.open('src/a.ts', calling('no_such_method'));
  await editor.shown('src/a.ts', isMissing('no_such_method'));
  expect(copies()).toHaveLength(1);
  expect(await editor.quit()).toBe(0);
  expect(copies()).toEqual([]);
  rmSync(temp, { recursive: true, force: true });
});
