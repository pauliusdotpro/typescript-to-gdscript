import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { delimiter, join, resolve } from 'path';
import {
  findTrustedProject,
  trustedProjectsFile,
  trustProject,
} from '../../src/config/trusted-projects.ts';
import { editorGodot } from '../../src/lsp/godot-path.ts';

const saved = { ...process.env };
const EXE = process.platform === 'win32' ? 'godot.exe' : 'godot';

/**
 * Opening a cloned repository must neither run a program out of it, nor have
 * the user's Godot load its scripts, which runs code.
 */
describe('editorGodot', () => {
  let root: string;
  let game: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'tstogd-godotpath-'));
    game = join(root, 'repo', 'game');
    mkdirSync(join(root, 'repo', '.git'), { recursive: true });
    mkdirSync(game);
    process.env.TSTOGD_CONFIG_DIR = join(root, 'settings');
    process.env.PATH = '';
    delete process.env.GODOT_PATH;
  });

  afterEach(() => {
    for (const name of ['GODOT_PATH', 'PATH', 'TSTOGD_CONFIG_DIR']) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    rmSync(root, { recursive: true, force: true });
  });

  function program(dir: string, name = EXE): string {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, name), '');
    return join(root, dir, name);
  }

  const config = (godotPath?: string): void =>
    writeFileSync(join(game, 'tstogd.json'), JSON.stringify({ godotPath }));
  const choice = () => editorGodot(game, { rootDir: game });
  const runCli = (godotPath: string): void =>
    trustProject({ rootDir: game }, godotPath);

  it('runs no Godot before the user ran the CLI in the project', () => {
    process.env.GODOT_PATH = program('apps');
    for (const path of [undefined, process.env.GODOT_PATH]) {
      config(path);
      expect(choice().path).toBeUndefined();
      expect(choice().notice).toContain('until you run "tstogd convert"');
    }
    runCli(process.env.GODOT_PATH);
    expect(choice()).toEqual({ path: process.env.GODOT_PATH });
  });

  it('never runs a program of the repository, or a network share', () => {
    program('repo/tools');
    program('repo/game/bin');
    const paths = [
      '../tools/' + EXE,
      'bin/' + EXE,
      join(root, 'repo/tools', EXE),
      '..\\game\\bin/../../tools/' + EXE,
      '//host/share/godot.exe',
      '\\\\host\\share\\godot.exe',
      '\\\\?\\UNC\\host\\share\\godot.exe',
    ].filter((path) => process.platform === 'win32' || !path.includes('\\'));
    for (const path of paths) {
      config(path);
      // Even if the CLI ran it: `git pull` may bring another one.
      runCli(resolve(game, path));
      expect([path, choice().path]).toEqual([path, 'godot']);
      expect(choice().notice).toContain('GODOT_PATH');
    }
    process.env.GODOT_PATH = '/opt/godot';
    expect(choice().path).toBe('/opt/godot');
  });

  it('looks through links into the repository', () => {
    program('repo/tools');
    symlinkSync(join(root, 'repo/tools'), join(root, 'link'), 'junction');
    config(join(root, 'link', EXE));
    runCli(join(root, 'link', EXE));
    expect(choice().path).toBe('godot');
  });

  it('runs one elsewhere only when the user chose it', () => {
    const godot = program('apps');
    for (const path of [godot, '../../apps/' + EXE]) {
      config(path);
      runCli('godot');
      expect(choice().path).toBe('godot');
      expect(choice().notice).toContain('to confirm it');
      runCli(godot);
      expect(choice()).toEqual({ path: godot });
    }
    runCli('godot');
    process.env.GODOT_PATH = godot;
    expect(choice()).toEqual({ path: godot });
    delete process.env.GODOT_PATH;
    process.env.PATH = ['.', join(root, 'apps')].join(delimiter);
    expect(choice()).toEqual({ path: godot });
  });

  it('runs one in the repository when GODOT_PATH names it', () => {
    const godot = program('repo/tools');
    process.env.GODOT_PATH = godot;
    config('../tools/' + EXE);
    runCli('godot');
    expect(choice()).toEqual({ path: godot });
  });

  it('keeps the list of projects in the user settings, without gone ones', () => {
    const other = join(root, 'other');
    mkdirSync(other);
    trustProject({ rootDir: other }, 'a');
    // The tstogd.json is what identifies a project, not its rootDir.
    trustProject({ configFile: join(game, 'tstogd.json'), rootDir: root }, 'b');
    expect(findTrustedProject(game)).toEqual({ godotPath: 'b' });
    expect(findTrustedProject(root)).toBeUndefined();
    rmSync(other, { recursive: true });
    runCli('c');
    expect(findTrustedProject(other)).toBeUndefined();
    expect(findTrustedProject(game)).toEqual({ godotPath: 'c' });
    writeFileSync(trustedProjectsFile(), 'not json');
    expect(findTrustedProject(game)).toBeUndefined();
  });
});
