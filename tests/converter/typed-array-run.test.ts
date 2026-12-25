/**
 * Runs fixtures in Godot, for output that parses and still can be wrong:
 * `Array[int]` against an untyped array is a runtime error, and only the
 * result tells whether an indexed write reached the array.
 */

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { GodotProject } from '../godot-project.ts';

/** What a script does with an instance `c` of the fixture, and its output. */
const RUNS: Record<string, { calls: string[]; output: string }> = {
  'typed-arrays': {
    calls: [
      'print(c.doubled(Array([4, 0], TYPE_INT, "", null)).is_typed())',
      'c.types(Dictionary({"ab": 1}, TYPE_STRING, "", null, TYPE_INT, "", null), KEY_A)',
      'c.uses()',
      'print(c.ids)',
    ],
    output: '[0, 1, 2, 3, 4]',
  },
  indexing: {
    calls: ['c.run()'],
    output: '21 (5.0, 4.0) 5.0 1.0 2.0 ab 4',
  },
};

describe('fixtures run in Godot', () => {
  for (const [name, { calls, output }] of Object.entries(RUNS)) {
    it(
      name,
      async () => {
        const project = new GodotProject('typed-arrays');
        try {
          const script = `${name}.gd`;
          const fixture = join(import.meta.dir, '../fixtures/ts-to-gd', script);
          project.write(script, readFileSync(fixture, 'utf-8'));
          project.write(
            'run.gd',
            `extends SceneTree\n\nfunc _init():\n\tvar c = load("res://${script}").new()\n` +
              calls.map((c) => `\t${c}\n`).join('') +
              '\tquit()\n',
          );
          // `class_name MyClass`, which a script may name itself.
          await project.registerClasses();
          // Without `quit()` after a script error, `--quit-after` ends the run.
          const run = await project.run([
            '--script',
            'res://run.gd',
            '--quit-after',
            '5',
          ]);
          expect(run.stderr).not.toContain('SCRIPT ERROR');
          expect(run.stdout).toContain(output);
        } finally {
          project.remove();
        }
      },
      120000,
    );
  }
});
