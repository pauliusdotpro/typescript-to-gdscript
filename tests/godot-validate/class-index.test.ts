/**
 * Godot's class list against the real Godot: a check used to reject every
 * use of a class (`Could not find type "A"`) until the editor had imported
 * the project, which no CI checkout has.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { basename, join, normalize } from 'path';
import { resolveGodotPath } from '../../src/config/index.ts';
import {
  parseIndex,
  parseScriptHeader,
} from '../../src/godot-validate/class-index.ts';
import {
  validateGdFiles,
  validateGdProject,
} from '../../src/godot-validate/index.ts';

const GODOT_PATH = resolveGodotPath();

let root: string;
let index: string;
let notices: string[];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tstogd-index-'));
  index = join(root, '.godot', 'global_script_class_cache.cfg');
  notices = [];
  mkdirSync(join(root, 's'));
  writeFileSync(join(root, 'project.godot'), 'config_version=5\n');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const write = (name: string, content: string): string => {
  const file = join(root, 's', name);
  writeFileSync(file, content);
  return file;
};

/** `<file>:<line> <message>` of every error of the whole-project check. */
async function check(...files: string[]): Promise<string[]> {
  const { diagnostics } = await validateGdProject({
    projectRoot: root,
    godotPath: GODOT_PATH,
    gdDir: join(root, 's'),
    sourceMapTable: new Map(files.map((f) => [normalize(f), {}])),
    notice: (m) => notices.push(m),
  });
  return diagnostics.map((d) => `${basename(d.file)}:${d.line} ${d.message}`);
}

const A = 'class_name A\nextends Node\nvar x: int = 1\n';
const USES_A = 'extends Node\nvar a: A\nfunc f() -> int:\n\treturn a.x\n';

describe('class index', () => {
  it('imports a project Godot never opened, once, and only when needed', async () => {
    const a = write('a.gd', A);
    expect(await check(a)).toEqual([]);
    expect(existsSync(index)).toBe(false);

    const b = write('b.gd', USES_A);
    expect(await check(a, b)).toEqual([]);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain('--import');

    expect(await check(a, b)).toEqual([]);
    expect(notices).toHaveLength(1);
  });

  it('still reports the real errors of such a project', async () => {
    const a = write('a.gd', A);
    const b = write('b.gd', USES_A + 'var s: String = A.new().x\n');
    const errors = await check(a, b);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.filter((e) => !e.startsWith('b.gd:5 '))).toEqual([]);
  });

  it('adds new, moved and removed classes to an existing list', async () => {
    const a = write('a.gd', A);
    const b = write('b.gd', USES_A);
    await check(a, b);
    const importedAt = statSync(join(root, '.godot', 'editor')).mtimeMs;
    notices = [];

    // Moved, plus a new class that extends it by path.
    const moved = join(root, 's', 'moved.gd');
    renameSync(a, moved);
    const c = write(
      'c.gd',
      '@tool\nclass_name C\nextends "res://s/moved.gd"\n',
    );
    const d = write(
      'd.gd',
      'extends Node\nvar c := C.new()\nfunc f() -> A:\n\treturn c\n',
    );
    expect(await check(moved, b, c, d)).toEqual([]);
    expect(notices).toEqual(["Added to Godot's class list: A, C"]);

    // Rewritten without an editor run, in the format Godot reads.
    expect(statSync(join(root, '.godot', 'editor')).mtimeMs).toBe(importedAt);
    const text = readFileSync(index, 'utf-8');
    expect(parseIndex(text)!.map((e) => [e.name, e.path])).toEqual([
      ['C', 'res://s/c.gd'],
      ['A', 'res://s/moved.gd'],
    ]);
    expect(text).toContain('"base": &"A",\n"class": &"C"');

    // A class that is gone is an error, not a stale success.
    rmSync(c);
    expect((await check(moved, b, d)).length).toBeGreaterThan(0);
    expect(
      parseIndex(readFileSync(index, 'utf-8'))!.map((e) => e.name),
    ).toEqual(['A']);
  });

  it('works for the single-file check', async () => {
    write('a.gd', A);
    const b = write('b.gd', USES_A);
    const run = (updateProject: boolean) =>
      validateGdFiles({
        gdFiles: [b],
        projectRoot: root,
        godotPath: GODOT_PATH,
        updateProject,
        notice: (m) => notices.push(m),
      });
    // The editor plugin: no import, and no false error either.
    expect((await run(false)).diagnostics).toEqual([]);
    expect(existsSync(join(root, '.godot'))).toBe(false);
    expect((await run(true)).diagnostics).toEqual([]);
    expect(existsSync(index)).toBe(true);
  });

  it('does not blame a script for an autoload its dependency uses', async () => {
    writeFileSync(
      join(root, 'project.godot'),
      'config_version=5\n\n[autoload]\n\nGame="*res://s/game.gd"\n',
    );
    const files = [
      write('game.gd', 'extends Node\nvar v := 1\n'),
      write('a.gd', 'class_name A\nextends Node\nfunc x():\n\treturn Game.v\n'),
      write('b.gd', 'extends A\nfunc y():\n\treturn x()\n'),
    ];
    expect(await check(...files.reverse())).toEqual([]);
  });
});

describe('parseScriptHeader', () => {
  it('reads the declaration in every spelling', () => {
    expect(
      parseScriptHeader(
        '@tool\n@icon("res://i.svg")\n@abstract class_name X extends Node2D\nvar a = 1\n',
      ),
    ).toEqual({
      name: 'X',
      base: 'Node2D',
      icon: 'res://i.svg',
      isAbstract: true,
      isTool: true,
    });
    expect(
      parseScriptHeader('## extends nothing\nextends "b.gd"\nclass_name Y\n'),
    ).toMatchObject({ name: 'Y', base: '"b.gd"', isAbstract: false });
  });

  it('ignores what follows the first member', () => {
    expect(
      parseScriptHeader(
        'extends Node\n@abstract class Inner:\n\tpass\nvar s = """\nclass_name No\n"""\n',
      ),
    ).toMatchObject({ name: undefined, base: 'Node', isAbstract: false });
  });
});
