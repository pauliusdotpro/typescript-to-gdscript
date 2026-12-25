import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { chmodSync, renameSync } from 'fs';
import { resolveConfig } from '../../src/config/index.ts';
import * as godotCheck from '../../src/godot-validate/project-check.ts';
import { Watcher } from '../../src/watcher/index.ts';
import type { WatcherOptions } from '../../src/watcher/types.ts';
import { lockFile } from '../output/lock-file.ts';
import { crashingScript, script, TestProject } from '../output/test-project.ts';

let project: TestProject;
let watcher: Watcher | null = null;
let messages: string[] = [];

/** Start `watch` as the CLI does and wait for the initial scan. */
async function start(options: Partial<WatcherOptions> = {}): Promise<void> {
  const cfg = resolveConfig({ configDir: project.dir, writesGd: true });
  messages = [];
  watcher = new Watcher({
    ...cfg,
    externalPackages: [],
    tsConfigPath: cfg.tsconfig,
    godotPath: undefined,
    noCheck: true,
    onDiagnostic: (file, message, severity) => {
      const name = file.slice(project.dir.length + 1).replace(/\\/g, '/');
      messages.push(`${severity} ${name}: ${message}`);
    },
    ...options,
  });
  const log = spyOn(console, 'log').mockImplementation(() => {});
  watcher.start();
  await until(() =>
    log.mock.calls.some(([text]) => String(text).startsWith('Initial scan')),
  );
  log.mockRestore();
}

afterEach(async () => {
  await watcher?.stop();
  watcher = null;
  project?.dispose();
});

async function until(condition: () => boolean, ms = 15_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error(
        `Timed out waiting for ${condition}\n${messages.join('\n')}`,
      );
    }
    await Bun.sleep(20);
  }
}

const reported = (part: string) => () =>
  messages.some((message) => message.includes(part));
const contains = (name: string, part: string) => () =>
  project.has(name) && project.read(name).includes(part);

/** A save that proves the watcher still runs. */
async function expectAlive(): Promise<void> {
  const mark = `alive ${messages.length}`;
  project.write('src/alive.ts', script('Alive', mark));
  await until(contains('scripts/alive.gd', mark));
}

describe('watch: files it must not or cannot write', () => {
  it('refuses a hand-written .gd at startup and later', async () => {
    project = new TestProject();
    const mine = 'extends Node\n';
    project.write('scripts/enemy.gd', mine);
    project.write('src/enemy.ts', script('Enemy'));
    await start();
    expect(reported('enemy.gd exists and was not generated')()).toBe(true);

    project.write('scripts/boss.gd', mine);
    project.write('src/boss.ts', script('Boss'));
    await until(reported('boss.gd exists and was not generated'));
    expect(project.read('scripts/enemy.gd')).toBe(mine);
    expect(project.read('scripts/boss.gd')).toBe(mine);
    await expectAlive();
  });

  it('reports a .gd edited by hand when it happens, until it is undone', async () => {
    project = new TestProject();
    project.write('src/enemy.ts', script('Enemy'));
    await start();
    const generated = project.read('scripts/enemy.gd');
    const edited = `${generated}\nvar tweak := 3\n`;
    project.write('scripts/enemy.gd', edited);
    await until(reported('scripts/enemy.gd was edited after tstogd generated'));
    expect(project.read('scripts/enemy.gd')).toBe(edited);

    project.write('scripts/enemy.gd', generated);
    await expectAlive();
    project.write('src/enemy.ts', script('Enemy', 2));
    await until(contains('scripts/enemy.gd', 'print(2)'));
  });

  it('survives a read-only .gd and writes it once it can', async () => {
    project = new TestProject();
    project.write('src/enemy.ts', script('Enemy'));
    await start();
    const gd = project.path('scripts/enemy.gd');
    chmodSync(gd, 0o444);
    project.write('src/enemy.ts', script('Enemy', 2));
    await until(reported("Couldn't write scripts/enemy.gd"));
    chmodSync(gd, 0o644);
    await expectAlive();
    await until(contains('scripts/enemy.gd', 'print(2)'));
  });

  // Elsewhere a file that is open can still be replaced.
  it.if(process.platform === 'win32')(
    'survives a locked .gd and writes it once it can',
    async () => {
      project = new TestProject();
      project.write('src/enemy.ts', script('Enemy'));
      await start();
      const release = await lockFile(project.path('scripts/enemy.gd'));
      try {
        project.write('src/enemy.ts', script('Enemy', 2));
        await until(reported("Couldn't write scripts/enemy.gd"));
      } finally {
        await release();
      }
      await expectAlive();
      await until(contains('scripts/enemy.gd', 'print(2)'));
    },
  );
});

describe('watch: sources in a bad state', () => {
  it('goes on after a file that crashes the converter', async () => {
    project = new TestProject();
    project.write('src/bad.ts', crashingScript('Bad'));
    project.write('src/good.ts', script('Good'));
    await start({ noCheck: false });
    expect(reported('The converter crashed')()).toBe(true);
    expect(project.has('scripts/good.gd')).toBe(true);
    // The check converts what isn't cached and must survive it as well.
    const log = spyOn(console, 'log').mockImplementation(() => {});
    const error = spyOn(console, 'error').mockImplementation(() => {});
    await until(() =>
      log.mock.calls.some(([text]) => String(text).startsWith('[check]')),
    );
    const errors = error.mock.calls.flat().join('\n');
    log.mockRestore();
    error.mockRestore();
    expect(errors).toContain('The converter crashed');
    expect(errors).not.toContain('[check] Failed');
    await expectAlive();
  });

  it('keeps the last good output through a half-typed or empty source', async () => {
    project = new TestProject();
    project.write('src/enemy.ts', script('Enemy'));
    await start();
    const good = project.read('scripts/enemy.gd');
    project.write('src/enemy.ts', 'export class Enemy extends Node {\n  _re');
    await until(reported('Syntax error, so nothing was converted'));
    expect(project.read('scripts/enemy.gd')).toBe(good);
    project.write('src/enemy.ts', '');
    await until(reported('The file is empty'));
    expect(project.read('scripts/enemy.gd')).toBe(good);
    project.write('src/enemy.ts', script('Enemy', 2));
    await until(contains('scripts/enemy.gd', 'print(2)'));
  });
});

describe('watch: output that depends on other files', () => {
  const FIELD = 'done: () => void = () => {};';
  const data = (member: string): string =>
    `export class Data extends Node {\n  ${member}\n}\n`;

  it('updates it along a chain of imports, without any error to go by', async () => {
    project = new TestProject();
    project.write('src/data.ts', data(FIELD));
    project.write(
      'src/middle.ts',
      "import { Data } from './data';\nexport class Middle extends Node {\n  data!: Data;\n}\n",
    );
    project.write(
      'src/user.ts',
      "import { Middle } from './middle';\nexport class User extends Node {\n  middle!: Middle;\n" +
        '  _ready(): void {\n    this.middle.data.done();\n  }\n}\n',
    );
    await start();
    expect(contains('scripts/user.gd', 'data.done.call()')()).toBe(true);

    project.write('src/data.ts', data('done(): void {}'));
    await until(contains('scripts/user.gd', 'data.done()'));

    // While the source doesn't parse its types are guesses.
    project.write('src/data.ts', `${data(FIELD)}\nexport class {`);
    await until(reported('Syntax error'));
    await Bun.sleep(300);
    expect(contains('scripts/user.gd', 'data.done()')()).toBe(true);
    project.write('src/data.ts', data(FIELD));
    await until(contains('scripts/user.gd', 'data.done.call()'));
  });

  it('follows a hand-written declaration file', async () => {
    project = new TestProject();
    project.write('src/shape.d.ts', 'interface Shape { done(): void }\n');
    project.write(
      'src/user.ts',
      'export class User extends Node {\n  shape!: Shape;\n  _ready(): void {\n    this.shape.done();\n  }\n}\n',
    );
    await start();
    const before = project.read('scripts/user.gd');
    project.write('src/shape.d.ts', 'interface Shape { done: () => void }\n');
    await until(() => project.read('scripts/user.gd') !== before);
  });

  it('restarts with output that a change while it was off made outdated', async () => {
    project = new TestProject();
    project.write('src/data.ts', data(FIELD));
    project.write(
      'src/user.ts',
      "import { Data } from './data';\nexport class User extends Node {\n  data!: Data;\n  _ready(): void {\n    this.data.done();\n  }\n}\n",
    );
    await start();
    await watcher!.stop();
    project.write('src/data.ts', data('done(): void {}'));
    await start();
    expect(contains('scripts/user.gd', 'data.done()')()).toBe(true);
  });

  it('reconverts and rechecks the users of a deleted file', async () => {
    project = new TestProject();
    project.write('src/data.ts', data(FIELD));
    project.write(
      'src/user.ts',
      "import { Data } from './data';\nexport class User extends Node {\n  data!: Data;\n}\n",
    );
    await start({ noCheck: false });
    const log = spyOn(console, 'log').mockImplementation(() => {});
    const error = spyOn(console, 'error').mockImplementation(() => {});
    const checks = (): number =>
      log.mock.calls.filter(([text]) => String(text).startsWith('[check]'))
        .length;
    try {
      await until(() => checks() > 0);
      error.mockClear();
      const before = checks();
      project.delete('src/data.ts');
      await until(() => checks() > before);
      expect(error.mock.calls.flat().join('\n')).toContain(
        "Cannot find module './data'",
      );
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
  });
});

describe('watch: deleted and renamed sources', () => {
  async function watchedEnemy(): Promise<void> {
    project = new TestProject();
    project.write('src/enemy.ts', script('Enemy'));
    project.write('src/main.ts', script('Main'));
    await start();
    project.write('scripts/enemy.gd.uid', 'uid://enemy1\n');
  }

  it('renames the .gd with its UID', async () => {
    await watchedEnemy();
    renameSync(project.path('src/enemy.ts'), project.path('src/goblin.ts'));
    await until(() => project.has('scripts/goblin.gd'));
    await until(() => !project.has('scripts/enemy.gd'));
    expect(project.read('scripts/goblin.gd.uid')).toBe('uid://enemy1\n');
    expect(project.has('scripts/enemy.gd.uid')).toBe(false);
    await until(() => !project.has('types/scripts/enemy.gd.d.ts'));
    expect(project.has('types/scripts/goblin.gd.d.ts')).toBe(true);
  });

  it('recognises a rename made of a new file and a later deletion', async () => {
    await watchedEnemy();
    project.write('src/goblin.ts', script('Enemy', 'renamed'));
    await until(() => project.has('scripts/goblin.gd'));
    project.delete('src/enemy.ts');
    await until(() => project.has('scripts/goblin.gd.uid'));
    expect(project.has('scripts/enemy.gd')).toBe(false);
    expect(project.read('scripts/goblin.gd')).toContain('renamed');
  });

  it('removes the output of a deleted source, but not at once', async () => {
    await watchedEnemy();
    project.delete('src/enemy.ts');
    await Bun.sleep(400);
    expect(project.has('scripts/enemy.gd')).toBe(true);
    await until(() => !project.has('scripts/enemy.gd'));
    expect(project.has('scripts/enemy.gd.uid')).toBe(false);
    expect(project.has('scripts/main.gd')).toBe(true);
  });
});

describe('watch: typings of an edited scene', () => {
  const scene = (extra: string): string =>
    '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://scripts/main.gd" id="1"]\n\n' +
    '[node name="Main" type="Node2D"]\nscript = ExtResource("1")\n\n' +
    `[node name="Go" type="Button" parent="."]\n\n${extra}` +
    '[connection signal="pressed" from="Go" to="." method="_on_go_pressed"]\n';

  it('keep its signal connections, and go when the scene does', async () => {
    project = new TestProject();
    project.write('src/main.ts', script('Main'));
    project.write('main.tscn', scene(''));
    await start();
    const typings = 'types/main.tscn.d.ts';
    expect(project.read(typings)).toContain('_on_go_pressed');
    project.write(
      'main.tscn',
      scene('[node name="Stop" type="Button" parent="."]\n\n'),
    );
    await until(contains(typings, 'Stop'));
    expect(project.read(typings)).toContain('_on_go_pressed');
    project.delete('main.tscn');
    await until(() => !project.has(typings));
  });
});

describe('watch: an edited project.godot', () => {
  it('keeps the reference to the engine typings', async () => {
    project = new TestProject();
    project.write('src/main.ts', script('Main'));
    await start();
    const index = 'types/_index.d.ts';
    expect(project.read(index)).toContain('/// <reference');
    project.write(
      'project.godot',
      'config_version=5\n\n[autoload]\n\nGame="*res://scripts/main.gd"\n',
    );
    await until(contains(index, 'const Game'));
    expect(project.read(index)).toContain('/// <reference');
  });
});

describe('watch: Godot processes', () => {
  async function countRuns(noCheck: boolean): Promise<number[]> {
    project = new TestProject();
    for (let i = 0; i < 12; i++) project.write(`src/s${i}.ts`, script(`S${i}`));
    let running = 0;
    let most = 0;
    const files: number[] = [];
    const run = spyOn(godotCheck, 'compileGdScripts').mockImplementation(
      async (_godot, _root, paths) => {
        files.push(paths.length);
        most = Math.max(most, ++running);
        await Bun.sleep(100);
        running--;
        return { run: { stdout: '', stderr: '', code: 0 }, complete: true };
      },
    );
    const log = spyOn(console, 'log').mockImplementation(() => {});
    try {
      await start({ godotPath: process.env.GODOT_PATH ?? 'godot', noCheck });
      await until(() => files.length > 0 && running === 0);
      await Bun.sleep(1500);
      expect(most).toBe(1);
      return files;
    } finally {
      run.mockRestore();
      log.mockRestore();
    }
  }

  it('checks a cold start in one run', async () => {
    expect(await countRuns(false)).toEqual([12]);
  });

  it('does so with --no-check, too', async () => {
    expect(await countRuns(true)).toEqual([12]);
  });
});
