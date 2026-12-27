/**
 * A GDScript lambda has copies of the locals it uses, an arrow function shares
 * them. Runs a script as it was written, and once more after its way through
 * TypeScript: both have to give the same.
 */

import { expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import { COMPILER_OPTIONS } from '../../src/browser/index.ts';
import { convertTsToGd } from '../../src/converter/ts-to-gd/index.ts';
import * as ts from '../../src/typescript/index.ts';
import { GodotProject } from '../godot-project.ts';

const FIXTURES = join(import.meta.dir, '../fixtures/gd-to-ts');
const TYPINGS = resolve(import.meta.dir, '../../typings/index.d.ts');

it('migrated lambdas keep the copies they had', async () => {
  const read = (name: string) => readFileSync(join(FIXTURES, name), 'utf-8');
  const path = resolve('/scripts/lambda-copies.ts');
  const program = ts.createProgram(
    [TYPINGS, path],
    COMPILER_OPTIONS,
    new Map([[path, read('lambda-copies.ts')]]),
  );
  const { code, diagnostics } = convertTsToGd({
    filePath: path,
    rootDir: resolve('/scripts'),
    program,
  });
  expect(diagnostics).toEqual([]);

  const project = new GodotProject('lambda-copies');
  try {
    // Two scripts can't have one `class_name`.
    const unnamed = (text: string) => text.replace(/^class_name .*\n/m, '');
    project.write('before.gd', unnamed(read('lambda-copies.gd')));
    project.write('after.gd', unnamed(code));
    project.write(
      'run.gd',
      'extends SceneTree\n\nfunc _init():\n' +
        '\tprint("BEFORE ", load("res://before.gd").new().all())\n' +
        '\tprint("AFTER ", load("res://after.gd").new().all())\n' +
        '\tquit()\n',
    );
    const args = ['--script', 'res://run.gd', '--quit-after', '5'];
    const run = await project.run(args);
    expect(run.stderr).not.toContain('SCRIPT ERROR');
    const [, before] = /^BEFORE (.*)$/m.exec(run.stdout) ?? [];
    const [, after] = /^AFTER (.*)$/m.exec(run.stdout) ?? [];
    expect(before).toBe(
      '[[1, 5], [1, 1, 0], 0, [2, 2, 10], [[0, 0, 0], [1, 10, 1], [2, 20, 2]], ' +
        '[9], [1.0, 7.0], [6, 2, 8], [[2, 2, 11], [2, 2, 11], 100], 3, 8]',
    );
    expect(after).toBe(before);
  } finally {
    project.remove();
  }
}, 120000);
