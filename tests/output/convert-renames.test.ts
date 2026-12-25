import { afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, readFileSync, renameSync, symlinkSync } from 'fs';
import { hashText } from '../../src/output/manifest.ts';
import { runGodot } from '../../src/godot-validate/run-godot.ts';
import { FOLDS_CASE } from '../../src/utils/path-key.ts';
import { script, TestProject, type CliResult } from './test-project.ts';

const GODOT = process.env.GODOT_PATH || 'godot';

let project: TestProject;
afterEach(() => project?.dispose());

const uidOf = (name: string): string => `uid://${name.replace(/\W/g, '')}`;

/** A scene with one node per script, by path and UID. */
function scene(names: string[], uids = true): string {
  return [
    `[gd_scene load_steps=${names.length + 1} format=3]`,
    ...names.map(
      (name, i) =>
        `[ext_resource type="Script"${uids ? ` uid="${uidOf(name)}"` : ''} path="res://scripts/${name}.gd" id="${i}"]`,
    ),
    '[node name="Root" type="Node"]',
    ...names.map(
      (_, i) =>
        `[node name="N${i}" type="Node" parent="."]\nscript = ExtResource("${i}")`,
    ),
    '',
  ].join('\n\n');
}

/** Convert these scripts, give each a UID and refer to all in a scene. */
async function converted(sources: Record<string, string>): Promise<void> {
  project = new TestProject();
  const names = Object.keys(sources);
  for (const name of names) project.write(`src/${name}.ts`, sources[name]);
  const result = await project.cli('convert', '--no-check');
  expect(result.exitCode, result.stderr).toBe(0);
  for (const name of names) {
    project.write(`scripts/${name}.gd.uid`, `${uidOf(name)}\n`);
  }
  project.write('main.tscn', scene(names));
  project.write(
    'project.godot',
    `config_version=5\n\n[autoload]\n\n${names
      .map((name) => `${name.replace(/\W/g, '')}="*res://scripts/${name}.gd"\n`)
      .join('')}`,
  );
}

function rename(from: string, to: string): void {
  mkdirSync(project.path(`${to}/..`), { recursive: true });
  renameSync(project.path(from), project.path(to));
}

/** Where the scene says each of its nodes gets its script. */
const paths = (file = 'main.tscn'): string[] =>
  [...project.read(file).matchAll(/ path="res:\/\/scripts\/(.*)\.gd"/g)].map(
    (match) => match[1],
  );
const autoloads = (): string[] =>
  [...project.read('project.godot').matchAll(/scripts\/(.*)\.gd"/g)].map(
    (match) => match[1],
  );
const uid = (name: string): string =>
  project.read(`scripts/${name}.gd.uid`).trim();

async function convert(...args: string[]): Promise<CliResult> {
  return project.cli('convert', '--no-check', ...args);
}

describe('convert: scripts that trade places', () => {
  it('follows two files that swapped names', async () => {
    await converted({ a: script('A'), b: script('B') });
    rename('src/a.ts', 'src/t');
    rename('src/b.ts', 'src/a.ts');
    rename('src/t', 'src/b.ts');

    const result = await convert();

    expect(result.exitCode, result.stderr).toBe(0);
    expect(result.stdout).toContain('scripts/a.gd -> scripts/b.gd');
    expect(result.stdout).toContain(
      'main.tscn now refers to res://scripts/b.gd, res://scripts/a.gd',
    );
    expect(paths()).toEqual(['b', 'a']);
    expect(autoloads()).toEqual(['b', 'a']);
    expect(project.read('scripts/b.gd')).toContain('class_name A');
    expect(project.read('scripts/a.gd')).toContain('class_name B');
    expect([uid('a'), uid('b')]).toEqual([uidOf('b'), uidOf('a')]);
    expect(project.outputs()).toMatchObject({
      'a.gd': { class: 'B' },
      'b.gd': { class: 'A' },
    });
    expect(project.files('scripts')).toEqual([
      '.tstogd-manifest',
      'a.gd',
      'a.gd.uid',
      'b.gd',
      'b.gd.uid',
    ]);
    expect((await convert()).stdout).not.toContain('Renamed');
  });

  it('does so for scripts without class_name that were edited, too', async () => {
    const state = (value: string): string =>
      `export class _State extends Node {\n  ${value}: int = 1;\n}\n`;
    await converted({ a: state('jump'), b: state('walk') });
    project.write('src/a.ts', state('walk'));
    project.write('src/b.ts', state('jump'));
    expect((await convert()).exitCode).toBe(0);
    expect(paths()).toEqual(['b', 'a']);
    expect(uid('b')).toBe(uidOf('a'));
  });

  it('follows a chain of renames', async () => {
    await converted({ a: script('A'), b: script('B') });
    rename('src/b.ts', 'src/c.ts');
    rename('src/a.ts', 'src/b.ts');
    const result = await convert();
    expect(result.exitCode, result.stderr).toBe(0);
    expect(paths()).toEqual(['b', 'c']);
    expect([uid('b'), uid('c')]).toEqual([uidOf('a'), uidOf('b')]);
    expect(project.has('scripts/a.gd')).toBe(false);
  });

  it('does so when only one of the files is converted', async () => {
    await converted({ a: script('A'), b: script('B') });
    rename('src/a.ts', 'src/t');
    rename('src/b.ts', 'src/a.ts');
    rename('src/t', 'src/b.ts');
    expect((await convert('src/a.ts')).exitCode).toBe(0);
    expect(paths()).toEqual(['b', 'a']);
    expect(project.read('scripts/b.gd')).toContain('class_name A');
  });

  it('has Godot run each script where it ran before', async () => {
    const who = (name: string): string =>
      `export class ${name} extends Node {\n  _ready() {\n    print("${name} on " + this.name);\n  }\n}\n`;
    const godot = async (...args: string[]): Promise<string[]> => {
      const run = await runGodot(GODOT, ['--path', project.dir, ...args], {
        timeoutMs: 60_000,
      });
      return run.stdout.split(/\r?\n/).filter((line) => / on N/.test(line));
    };
    await converted({ a: who('A'), b: who('B') });
    project.write('project.godot', 'config_version=5\n');
    project.delete('scripts/a.gd.uid', 'scripts/b.gd.uid', 'main.tscn');
    await godot('--import');
    const uids = ['a', 'b'].map((name) => uid(name));
    project.write(
      'main.tscn',
      scene(['a', 'b'])
        .replace(uidOf('a'), uids[0])
        .replace(uidOf('b'), uids[1]),
    );
    const before = await godot('main.tscn', '--quit-after', '2');
    expect(before).toEqual(['A on N0', 'B on N1']);
    rename('src/a.ts', 'src/t');
    rename('src/b.ts', 'src/a.ts');
    rename('src/t', 'src/b.ts');
    expect((await convert()).exitCode).toBe(0);
    await godot('--import');
    expect(await godot('main.tscn', '--quit-after', '2')).toEqual(before);
  }, 120_000);
});

describe('convert: when it is not clear where a script went', () => {
  const body = (name: string): string =>
    `export class ${name} extends Node {\n  speed: int = 1;\n  jump(): void {}\n  walk(): void {}\n}\n`;

  it('says so and fails, once', async () => {
    await converted({ a: body('A'), b: body('B') });
    // Swapped and edited, or only the classes renamed? Both look like this.
    project.write('src/a.ts', body('B').replace('speed', 'pace'));
    project.write('src/b.ts', body('A').replace('speed', 'pace'));
    const result = await convert();
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(/a\.ts: This file had the class A/);
    expect(result.stderr).toMatch(/b\.ts: This file had the class B/);
    expect(paths()).toEqual(['a', 'b']);
    expect((await convert()).exitCode).toBe(0);
  });

  it('lets the old text decide between two classes that were renamed', async () => {
    const one =
      'export class A extends Node {\n  jump: int = 1; run: int = 2; hop: int = 3;\n}\n';
    const two =
      'export class B extends Node {\n  hp: int = 1; mana: int = 2; gold: int = 3;\n}\n';
    await converted({ a: one, b: two });
    project.write('src/a.ts', one.replace('class A', 'class B'));
    project.write('src/b.ts', two.replace('class B', 'class A'));
    const result = await convert();
    expect(result.exitCode, result.stderr).toBe(0);
    expect(paths()).toEqual(['a', 'b']);
    expect(uid('a')).toBe(uidOf('a'));
  });

  it('keeps the original when a copy of it was made', async () => {
    await converted({ a: script('A') });
    project.write('src/backup.ts', script('A'));
    project.write('src/a.ts', script('A', 'edited'));
    await convert();
    expect(paths()).toEqual(['a']);
    expect(uid('a')).toBe(uidOf('a'));
    expect(project.has('scripts/backup.gd.uid')).toBe(false);
  });

  it('converts nothing over a script that has to stay', async () => {
    await converted({ a: script('A'), b: script('B') });
    const edited = `${project.read('scripts/a.gd')}# mine\n`;
    project.write('scripts/a.gd', edited);
    rename('src/a.ts', 'src/t');
    rename('src/b.ts', 'src/a.ts');
    rename('src/t', 'src/b.ts');

    for (let i = 0; i < 2; i++) {
      const result = await convert();
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(
        /a\.ts:1:1 - Not converted, because scripts\/a\.gd still belongs to another script, which is src\/b\.ts now/,
      );
      expect(result.stderr).toContain('Undo that edit or delete the file');
      expect(project.read('scripts/a.gd')).toBe(edited);
      expect(project.read('scripts/b.gd')).toContain('class_name B');
    }

    project.write('scripts/a.gd', edited.replace('# mine\n', ''));
    expect((await convert()).exitCode).toBe(0);
    expect(paths()).toEqual(['b', 'a']);
  });
});

describe('convert: a file and its class renamed together', () => {
  const enemy = (name: string): string =>
    `export class ${name} extends Node {\n  health: int = 100;\n  take_damage(amount: int): void {\n    this.health -= amount;\n  }\n}\n`;

  it('is a rename, going by what is in it', async () => {
    await converted({ enemy: enemy('Enemy'), other: script('Other') });
    project.delete('src/enemy.ts');
    project.write('src/goblin.ts', enemy('Goblin'));
    const result = await convert();
    expect(result.exitCode, result.stderr).toBe(0);
    expect(paths()).toEqual(['goblin', 'other']);
    expect(uid('goblin')).toBe(uidOf('enemy'));
  });

  it('finds the right one among several new files', async () => {
    await converted({ enemy: enemy('Enemy') });
    project.delete('src/enemy.ts');
    project.write('src/goblin.ts', enemy('Goblin'));
    project.write('src/shop.ts', script('Shop'));
    expect((await convert()).exitCode).toBe(0);
    expect(paths()).toEqual(['goblin']);
  });

  it('is not one when the new file is something else', async () => {
    await converted({ enemy: enemy('Enemy') });
    project.delete('src/enemy.ts');
    project.write(
      'src/shop.ts',
      'export class Shop extends Control {\n  prices: int[] = [3];\n  open(): void {\n    this.show();\n  }\n}\n',
    );
    const result = await convert();
    // The scene lost its script: that isn't a success, and the UID goes.
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('Removed scripts/enemy.gd');
    expect(result.stderr).toMatch(
      /main\.tscn: Still refers to the removed res:\/\/scripts\/enemy\.gd \(uid:\/\/enemy\): src\/enemy\.ts is gone\. If it became scripts\/shop\.gd, write uid:\/\/enemy into/,
    );
    expect(project.has('scripts/shop.gd.uid')).toBe(false);
  });
});

describe('convert: references to a renamed script', () => {
  it('names embedded scripts and other mentions, and fails', async () => {
    await converted({ a: script('A') });
    project.write(
      'builtin.tscn',
      '[gd_scene format=3]\n\n[sub_resource type="GDScript" id="1"]\nscript/source = "extends Node\nvar a = preload(\\"res://scripts/a.gd\\")\n"\n',
    );
    rename('src/a.ts', 'src/a2.ts');
    const result = await convert();
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(
      /builtin\.tscn: Still refers to res:\/\/scripts\/a\.gd\. The script is res:\/\/scripts\/a2\.gd now/,
    );
  });

  it('keeps its hands off a .gd behind a link', async () => {
    project = new TestProject();
    project.write('src/a.ts', script('A'));
    await convert();
    const mine = 'extends Node\n';
    project.write('elsewhere/linked.gd', mine);
    symlinkSync(
      project.path('elsewhere'),
      project.path('scripts/link'),
      'junction',
    );
    const line = {
      file: 'link/linked.gd',
      source: '../src/gone.ts',
      ts: '0',
      gd: hashText(mine),
    };
    project.write(
      'scripts/.tstogd-manifest',
      `${project.read('scripts/.tstogd-manifest')}${JSON.stringify(line)}\n`,
    );
    const result = await convert();
    expect(result.stderr).toContain('reached through a link');
    expect(project.read('elsewhere/linked.gd')).toBe(mine);
  });

  it('removes the output of the last source as well', async () => {
    await converted({ a: script('A') });
    project.delete('main.tscn', 'src/a.ts');
    project.write('project.godot', 'config_version=5\n');
    const result = await project.cli('convert');
    expect(result.exitCode, result.stderr).toBe(0);
    expect(result.stdout).toContain('Removed scripts/a.gd');
    expect(project.files('scripts')).toEqual(['.tstogd-manifest']);
    expect(project.has('types/scripts/a.gd.d.ts')).toBe(false);
  });
});

describe.if(FOLDS_CASE)('convert: a rename that only changes case', () => {
  it('moves the .gd and what refers to it', async () => {
    await converted({ Glob: script('_Glob'), Player: script('Player') });
    rename('src/Glob.ts', 'src/glob.ts');
    // The cache has the same content under the other name.
    const result = await convert('--use-cache');
    expect(result.exitCode, result.stderr).toBe(0);
    expect(project.files('scripts')).toContain('glob.gd');
    expect(project.files('scripts')).toContain('glob.gd.uid');
    expect(project.files('scripts')).not.toContain('Glob.gd');
    expect(paths()).toEqual(['glob', 'Player']);
    expect(autoloads()).toEqual(['glob', 'Player']);
    expect(project.files('types')).toContain('scripts/glob.gd.d.ts');
    expect(Object.keys(project.outputs())).toEqual(['Player.gd', 'glob.gd']);
  });

  it('renames folders, with hand-written scripts in them', async () => {
    await converted({ 'ui/hud/bar': script('Bar'), 'ui/fx': script('_Fx') });
    project.write('scripts/ui/hand.gd', 'extends Node\n');
    project.write('hand.tscn', scene(['ui/hand'], false));
    project.write(
      'src/main.ts',
      "import { _Fx } from './UI/fx';\nexport class Main extends Node {\n  fx: _Fx = new _Fx();\n}\n",
    );
    rename('src/ui', 'src/UI');
    expect((await convert()).exitCode).toBe(0);
    expect(project.files('scripts')).toEqual([
      '.tstogd-manifest',
      'UI/fx.gd',
      'UI/fx.gd.uid',
      'UI/hand.gd',
      'UI/hud/bar.gd',
      'UI/hud/bar.gd.uid',
      'main.gd',
    ]);
    expect(paths()).toEqual(['UI/hud/bar', 'UI/fx']);
    expect(paths('hand.tscn')).toEqual(['UI/hand']);
    expect(project.read('scripts/main.gd')).toContain('res://scripts/UI/fx.gd');
  });

  it('repairs an output whose case went wrong earlier', async () => {
    await converted({ player: script('Player') });
    rename('scripts/player.gd', 'scripts/Player.gd');
    project.write('main.tscn', scene(['Player']));
    expect((await convert()).exitCode).toBe(0);
    expect(project.files('scripts')).toContain('player.gd');
    expect(paths()).toEqual(['player']);
  });

  it('takes a file name in any case', async () => {
    await converted({ 'ui/Player': script('Player') });
    const result = await convert('SRC/UI/player.ts');
    expect(result.exitCode, result.stderr).toBe(0);
    expect(project.files('scripts')).toContain('ui/Player.gd');
    expect(result.stdout).not.toContain('Renamed');
  });

  it('stops when the setting and the folder differ in case', async () => {
    await converted({ a: script('A') });
    rename('scripts', 'Scripts');
    const result = await convert();
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(
      'The output folder is "scripts" in the settings, but "Scripts" on disk.',
    );
  });

  it('leaves an exported game with paths that exist', async () => {
    await converted({ Glob: script('_Glob', 'GLOB READY') });
    project.write(
      'export_presets.cfg',
      '[preset.0]\n\nname="L"\nplatform="Linux"\nrunnable=true\nexport_filter="all_resources"\n' +
        'include_filter=""\nexclude_filter=""\nexport_path=""\n\n[preset.0.options]\n\ncustom_template/debug=""\n',
    );
    project.write(
      'project.godot',
      'config_version=5\n\n[application]\n\nconfig/name="t"\nrun/main_scene="res://main.tscn"\nconfig/features=PackedStringArray("4.8")\n\n' +
        '[autoload]\n\nGlob="*res://scripts/Glob.gd"\n',
    );
    rename('src/Glob.ts', 'src/glob.ts');
    expect((await convert()).exitCode).toBe(0);
    const godot = (...args: string[]) =>
      runGodot(GODOT, args, { timeoutMs: 100_000 });
    await godot('--path', project.dir, '--import');
    const pck = project.path('out.pck');
    await godot('--path', project.dir, '--export-pack', 'L', pck);
    const bytes = readFileSync(pck).toString('latin1');
    expect(bytes).toContain('scripts/glob.gd');
    // Neither does the list of outputs ship with the game.
    expect(bytes).not.toContain('tstogd-manifest');
    mkdirSync(project.path('empty'));
    const run = await godot(
      '--path',
      project.path('empty'),
      '--main-pack',
      pck,
      '--quit-after',
      '5',
    );
    expect(run.stdout.match(/GLOB READY/g)).toHaveLength(2);
    expect(run.stderr).not.toContain('Attempt to open');
  }, 120_000);
});
