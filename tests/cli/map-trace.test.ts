import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { spawnSync } from 'child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { mapTrace } from '../../src/godot-validate/trace-map.ts';

const CLI = resolve(import.meta.dir, '../../src/cli/index.ts');

let root: string;

const TS = `type Unused = { a: string };

export class Player extends Node {
  _ready(): void {
    // a comment that stays
    this.hit(1);
  }

  hit(damage: int): void {
    print(damage);
  }
}
`;

function run(args: string[], input?: string) {
  const r = spawnSync('node', [CLI, ...args], {
    cwd: root,
    input,
    encoding: 'utf-8',
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tstogd-trace-'));
  mkdirSync(join(root, 'src/ui'), { recursive: true });
  writeFileSync(join(root, 'tstogd.json'), '{"cacheDir": "cache"}');
  writeFileSync(join(root, 'src/player.ts'), TS);
  writeFileSync(join(root, 'src/ui/menu.ts'), TS.replace('Player', 'Menu'));
  expect(run(['convert', '--no-check']).code).toBe(0);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Line of `text` in a converted script (1-based). */
function gdLine(rel: string, text: string): number {
  const lines = readFileSync(join(root, 'scripts', rel), 'utf-8').split('\n');
  return lines.findIndex((l) => l.includes(text)) + 1;
}

describe('map-trace', () => {
  it('maps every format to the TypeScript lines', () => {
    const hit = gdLine('player.gd', 'print(damage)');
    const ready = gdLine('player.gd', 'hit(1)');
    const abs = join(root, 'scripts', 'player.gd');
    const { code, stdout, stderr } = run(
      ['map-trace'],
      [
        // Godot console, and `adb logcat` / the iOS console around it
        `   at: hit (res://scripts/player.gd:${hit})`,
        `12-23 10:11:12.345  1234  1260 E godot   :        [1] _ready (res://scripts/player.gd:${ready})`,
        `Dec 23 10:11:12 iPhone Game(Godot)[512] <Error>:    at: hit (res://scripts/ui/menu.gdc:${hit})`,
        // Debugger panel
        `E 0:00:01:0565   player.gd:${hit} @ hit(): Something failed.`,
        `res://scripts/player.gd:${ready} - at function: _ready`,
        // Column, absolute path
        `res://scripts/player.gd:${hit}:2 - Parse Error: x`,
        `at: ${abs}:${hit}`,
        // Not a script of this project
        `   at: call (core/object/object.cpp:1234)`,
        `   at: x (res://addons/other/plugin.gd:7)`,
        '',
      ].join('\n'),
    );
    expect(stderr).toBe('');
    expect(stdout.split('\n')).toEqual([
      '   at: hit (src/player.ts:10)',
      '12-23 10:11:12.345  1234  1260 E godot   :        [1] _ready (src/player.ts:6)',
      'Dec 23 10:11:12 iPhone Game(Godot)[512] <Error>:    at: hit (src/ui/menu.ts:10)',
      'E 0:00:01:0565   src/player.ts:10 @ hit(): Something failed.',
      'src/player.ts:6 - at function: _ready',
      'src/player.ts:10:5 - Parse Error: x',
      'at: src/player.ts:10',
      '   at: call (core/object/object.cpp:1234)',
      '   at: x (res://addons/other/plugin.gd:7)',
      '',
    ]);
    expect(code).toBe(0);
  });

  it('reads a file and --text', () => {
    const trace = `res://scripts/player.gd:${gdLine('player.gd', 'print')}`;
    writeFileSync(join(root, 'log.txt'), trace);
    expect(run(['map-trace', 'log.txt']).stdout).toBe('src/player.ts:10\n');
    expect(run(['map-trace', '--text', trace]).stdout).toBe(
      'src/player.ts:10\n',
    );
  });

  it('refuses to map a .gd that is not the converted one', () => {
    const gd = join(root, 'scripts/player.gd');
    const trace = 'res://scripts/player.gd:9\n';
    writeFileSync(gd, '# new line\n' + readFileSync(gd, 'utf-8'));
    const r = run(['map-trace'], trace);
    expect(r.stdout).toBe(trace);
    expect(r.stderr).toContain('scripts/player.gd: it is not the file');
    expect(r.code).toBe(1);
  });

  it('accepts a .gd whose line endings git changed', () => {
    const gd = join(root, 'scripts/player.gd');
    const line = gdLine('player.gd', 'print');
    writeFileSync(gd, readFileSync(gd, 'utf-8').replace(/\n/g, '\r\n'));
    expect(run(['map-trace'], `res://scripts/player.gd:${line}`).stdout).toBe(
      'src/player.ts:10\n',
    );
  });

  it('says so when the .ts changed since, or there is no source map', () => {
    const trace = `res://scripts/player.gd:${gdLine('player.gd', 'print')}`;
    writeFileSync(join(root, 'src/player.ts'), '\n' + TS);
    const edited = run(['map-trace'], trace);
    expect(edited.stdout).toBe('src/player.ts:10\n');
    expect(edited.stderr).toContain('changed since it was converted');
    expect(edited.code).toBe(0);

    rmSync(join(root, 'cache'), { recursive: true });
    const missing = run(['map-trace'], trace);
    expect(missing.stdout).toBe(trace + '\n');
    expect(missing.stderr).toContain('tstogd convert');
    expect(missing.code).toBe(1);
  });

  it('does not guess between two scripts of the same name', () => {
    writeFileSync(join(root, 'src/ui/player.ts'), TS);
    const r = run(['map-trace'], 'player.gd:3 @ _ready()\n');
    expect(r.stdout).toBe('player.gd:3 @ _ready()\n');
    expect(r.stderr).toContain('src/player.ts');
    expect(r.stderr).toContain('src/ui/player.ts');
    expect(r.code).toBe(1);
  });

  it('does not take a hand-written script for a generated one', () => {
    for (const dir of ['scripts/zz', 'addons/x']) {
      mkdirSync(join(root, dir), { recursive: true });
      writeFileSync(join(root, dir, 'player.gd'), 'extends Node\n');
      const r = run(['map-trace'], 'player.gd:3 @ _ready()\n');
      expect(r.stdout).toBe('player.gd:3 @ _ready()\n');
      expect(r.stderr).toContain(`src/player.ts, ${dir}/player.gd`);
      expect(r.code).toBe(1);
      rmSync(join(root, dir), { recursive: true });
    }
  });

  it('maps a long line in no time', () => {
    const long = `${'x'.repeat(300_000)} ${'res://'.repeat(50_000)}`;
    const line = gdLine('player.gd', 'print');
    const many = `scripts/player.gd:${line} `.repeat(5_000);
    const start = performance.now();
    const output = mapTrace(
      `${long} res://scripts/player.gd:${line} ${many}`,
      ({ path }) => (path.startsWith('res://') ? 'HERE' : undefined),
    );
    expect(performance.now() - start).toBeLessThan(2000);
    expect(output).toBe(`${long} HERE ${many}`);
  });

  it('finds the start of a path', () => {
    const found = (text: string): string[] => {
      const paths: string[] = [];
      mapTrace(text, ({ path }) => {
        paths.push(path);
        return undefined;
      });
      return paths;
    };
    expect(found('at: f (res://my dir/a b.gd:3) C:\\x y\\c.gdc:4')).toEqual([
      'res://my dir/a b.gd',
      'C:\\x y\\c.gd',
    ]);
    expect(found('E  a.gd:1 x=[b.gd:2, "c d.gd:3"] .gd:4')).toEqual([
      'a.gd',
      'b.gd',
      'd.gd',
    ]);
    expect(found('file:///C:/x/a.gd:14 user://x.gd:3')).toEqual([
      'C:/x/a.gd',
      '//x.gd',
    ]);
  });

  it('fails when there is nothing to map', () => {
    const r = run(['map-trace'], 'all good\n');
    expect(r.stdout).toBe('all good\n');
    expect(r.code).toBe(1);
  });
});
