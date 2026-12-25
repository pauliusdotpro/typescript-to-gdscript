/**
 * What happens when Godot itself fails. Its output then looks like that of a
 * clean run, so the check used to pass. A stand-in program plays Godot: it
 * answers `--version` and then does what the project's `stub-mode` file says.
 */

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { execFile, execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, normalize, resolve } from 'path';
import {
  isGodotAvailable,
  validateGdFiles,
  validateGdProject,
} from '../../src/godot-validate/index.ts';
import { runGodot } from '../../src/godot-validate/run-godot.ts';

const STUB = `
const { readFileSync, existsSync } = require('fs');
const { join } = require('path');
const args = process.argv.slice(2);
const at = args.indexOf('--path');
const modeFile = at === -1 ? '' : join(args[at + 1], 'stub-mode');
if (args.includes('--version')) {
  console.log('4.8.stable.stub.000000000');
} else if (existsSync(modeFile)) {
  const mode = readFileSync(modeFile, 'utf-8');
  if (mode === 'hang') setTimeout(() => {}, 600000);
  else if (mode === 'load-failed') {
    console.error('ERROR: Failed to load script "res://a.gd" with error "Parse error".');
    console.log('tstogd: all scripts checked');
  } else {
    console.error('Program crashed with signal 11');
    process.exit(Number(mode));
  }
}
`;

let dir: string;
let stub: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'tstogd-stub-'));
  const source = join(dir, 'stub.cjs');
  stub = join(dir, process.platform === 'win32' ? 'stub.exe' : 'stub');
  writeFileSync(source, STUB);
  execFileSync(process.execPath, [
    'build',
    '--compile',
    source,
    '--outfile',
    stub,
  ]);
}, 60000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

function project(mode?: string): { root: string; script: string } {
  const root = mkdtempSync(join(dir, 'project-'));
  const script = join(root, 'a.gd');
  writeFileSync(join(root, 'project.godot'), 'config_version=5\n');
  writeFileSync(script, 'extends Node\n');
  if (mode !== undefined) writeFileSync(join(root, 'stub-mode'), mode);
  return { root, script };
}

const checkProject = (p: { root: string; script: string }, godotPath = stub) =>
  validateGdProject({
    projectRoot: p.root,
    godotPath,
    gdDir: p.root,
    sourceMapTable: new Map([[normalize(resolve(p.script)), {}]]),
  });

describe('Godot failing during a check', () => {
  it('a crash is an error of the project check', async () => {
    const { diagnostics } = await checkProject(project('139'));
    expect(diagnostics.map((d) => d.severity)).toEqual(['error']);
    expect(diagnostics[0]!.message).toContain('exited with code 139');
    expect(diagnostics[0]!.message).toContain('crashed with signal 11');
  });

  it('so is a run that ends early without an error code', async () => {
    const { diagnostics } = await checkProject(project());
    expect(diagnostics.map((d) => d.severity)).toEqual(['error']);
  });

  it('so is a script that did not load for an unknown reason', async () => {
    const p = project('load-failed');
    const { diagnostics } = await checkProject(p);
    expect(diagnostics.map((d) => [d.severity, d.file])).toEqual([
      ['error', p.script],
    ]);
  });

  it('a crash is an error of the single-file check', async () => {
    const p = project('139');
    const { diagnostics } = await validateGdFiles({
      gdFiles: [p.script],
      projectRoot: p.root,
      godotPath: stub,
    });
    expect(diagnostics.map((d) => [d.severity, d.file])).toEqual([
      ['error', p.script],
    ]);
    expect(diagnostics[0]!.message).toContain('exited with code 139');
  });

  it('exit code 1 without an error is an error, too', async () => {
    const p = project('1');
    const { diagnostics } = await validateGdFiles({
      gdFiles: [p.script],
      projectRoot: p.root,
      godotPath: stub,
    });
    expect(diagnostics.map((d) => d.severity)).toEqual(['error']);
  });

  it('a run that takes too long is stopped and reported', async () => {
    const run = await runGodot(stub, ['--path', project('hang').root], {
      timeoutMs: 1000,
    });
    expect(run.failure).toBe('did not finish within 1 s');
  });

  it('a missing Godot, or a program that is not Godot, is an error', async () => {
    for (const godotPath of [join(dir, 'missing.exe'), process.execPath]) {
      expect(await isGodotAvailable(godotPath)).toBe(false);
      const result = await checkProject(project(), godotPath);
      expect(result.godotAvailable).toBe(false);
      expect(result.diagnostics.map((d) => d.severity)).toEqual(['error']);
      expect(result.diagnostics[0]!.message).toContain(godotPath);
    }
  });

  it('`convert` exits with 1', async () => {
    const { root } = project('139');
    mkdirSync(join(root, 'src'));
    writeFileSync(
      join(root, 'src', 'b.ts'),
      'export class B extends Node {}\n',
    );
    writeFileSync(join(root, 'tstogd.json'), '{}');
    const cli = resolve(import.meta.dir, '../../src/cli/index.ts');
    const { code, output } = await new Promise<{
      code: unknown;
      output: string;
    }>((done) =>
      execFile(
        'node',
        [cli, 'convert', '--root-dir', root, '--godot-path', stub],
        { cwd: root },
        (err, stdout, stderr) =>
          done({ code: err ? err.code : 0, output: stdout + stderr }),
      ),
    );
    expect(output).toContain('exited with code 139');
    expect(output).not.toContain('no issues found');
    expect(code).toBe(1);
  });
});
