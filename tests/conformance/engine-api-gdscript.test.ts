import { describe, expect, it } from 'bun:test';
import { readdirSync } from 'fs';
import { join } from 'path';
import { runCases } from '../runtime/run-cases.ts';
import type { GodotCase, Twin } from './areas/godot-shared.ts';
import { caseOf } from './engine-api-twins.ts';
import type { Area } from './feature.ts';

/**
 * JavaScript can't tell what the cases of the `godot` areas should give, so
 * most of them have a twin written by hand in GDScript. It runs in the same
 * Godot, and has to give what the case expects.
 */
const DIR = join(import.meta.dirname, 'areas');

const all: { id: string; declared: GodotCase }[] = [];
for (const file of readdirSync(DIR).filter((f) => f.startsWith('godot-'))) {
  const module = (await import(join(DIR, file))) as Record<string, Area>;
  for (const { features } of Object.values(module)) {
    for (const [feature, { cases }] of Object.entries(features ?? {})) {
      for (const [name, declared] of Object.entries(cases)) {
        all.push({ id: `${feature}_${name}`, declared: declared as GodotCase });
      }
    }
  }
}

describe('the cases of the `godot` areas', () => {
  it('expect what GDScript gives', async () => {
    const twins = all.filter(
      ({ declared }) => declared.gdscript && 'run' in declared.gdscript,
    );
    expect(twins.length).toBeGreaterThan(200);
    const outcomes = await runCases(
      twins.map(({ id, declared }) =>
        caseOf(id, declared.gdscript as Twin, declared.base ?? 'RefCounted'),
      ),
    );
    const wrong = twins.flatMap(({ id, declared }) => {
      const { value, messages } = outcomes.get(id)!;
      const same = JSON.stringify(value) === JSON.stringify(declared.expect);
      return same && !messages
        ? []
        : [
            `${id}: ${messages?.join('; ') ?? JSON.stringify(value)}, not ${JSON.stringify(declared.expect)}`,
          ];
    });
    expect(wrong).toEqual([]);
  }, 240_000);

  it('have a twin in GDScript, a reason for none, or are JavaScript', () => {
    const without = all.filter(
      ({ declared }) =>
        declared.js === false &&
        declared.status !== 'refused' &&
        !declared.gdscript,
    );
    expect(without.map(({ id }) => id)).toEqual([]);
  });
});
