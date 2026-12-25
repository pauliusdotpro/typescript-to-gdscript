import { expect, it } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { resolveGodotPath } from '../../src/config/index.ts';
import { compileGdScripts } from '../../src/godot-validate/project-check.ts';

// The check runs after every save, so what it runs of the project matters.
it('starts no autoload; only static initialisers run', async () => {
  const root = mkdtempSync(join(tmpdir(), 'tstogd-project-check-'));
  const leave = (name: string): string =>
    `FileAccess.open("res://${name}.txt", FileAccess.WRITE)`;
  const write = (name: string, lines: string[]): void =>
    writeFileSync(join(root, name), `${lines.join('\n')}\n`);
  try {
    write('project.godot', [
      'config_version=5',
      '[autoload]',
      'Auto="*res://auto.gd"',
    ]);
    write('auto.gd', [
      'extends Node',
      `var member = ${leave('member')}`,
      'func _init():',
      `\t${leave('init')}`,
      'func _ready():',
      `\t${leave('ready')}`,
    ]);
    write('a.gd', ['extends Node', `static var s = ${leave('static')}`]);
    write('bad.gd', ['extends Node', 'var x: int = "text"']);

    const { run, complete } = await compileGdScripts(resolveGodotPath(), root, [
      'res://auto.gd',
      'res://a.gd',
      'res://bad.gd',
    ]);

    expect(complete).toBe(true);
    expect(run.stderr).toContain('res://bad.gd:2');
    const ran = ['member', 'init', 'ready', 'static'].filter((name) =>
      existsSync(join(root, `${name}.txt`)),
    );
    expect(ran).toEqual(['static']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
