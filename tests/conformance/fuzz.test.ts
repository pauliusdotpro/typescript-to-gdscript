import { beforeAll, describe, expect, it } from 'bun:test';
import { compare, type Comparison } from './fuzz/compare.ts';
import { writeProgram, type Program } from './fuzz/program.ts';
import { proofOf } from './fuzz/proof.ts';
import { ALL_TRAPS, TRAPS } from './fuzz/traps.ts';

/**
 * Generated programs of statements with side effects. Each one leaves a trace
 * of what it does, which has to be the same in JavaScript and in Godot.
 *
 * The bugs that are known already are left out, so that they don't hide others
 * (`fuzz/traps.ts`). Always the same programs, so a failure is one of the
 * change at hand. To look for new ones, with the first ones shrunk:
 * `bun tests/conformance/fuzz/hunt.ts <first seed> <count>`.
 *
 * `FUZZ_SEED` and `FUZZ_COUNT` choose other programs. `FUZZ_TRAPS=1` checks
 * instead that the programs do find each known bug (about two minutes).
 */
const SEED = Number(process.env['FUZZ_SEED'] ?? 1);
const COUNT = Number(process.env['FUZZ_COUNT'] ?? 70);
const WITH_TRAPS = process.env['FUZZ_TRAPS'] === '1';

describe.skipIf(WITH_TRAPS)('programs with side effects in Godot', () => {
  const programs = Array.from({ length: COUNT }, (_, i) =>
    writeProgram(SEED + i),
  );
  let results = new Map<string, Comparison>();

  beforeAll(async () => {
    results = await compare(programs);
  }, 600_000);

  it('writes the same program for a seed', () => {
    expect(writeProgram(SEED)).toEqual(programs[0]!);
  });

  it('leaves out few programs as invalid', () => {
    const invalid = [...results.values()].filter((r) => r.kind === 'invalid');
    expect(invalid.length).toBeLessThanOrEqual(COUNT * 0.02);
  });

  for (const { id, source } of programs) {
    it(id, () => {
      const { kind, detail } = results.get(id)!;
      if (kind === 'invalid') return;
      expect(`${kind} ${detail}`.trim(), source.file).toBe('same');
    });
  }
});

describe.skipIf(!WITH_TRAPS)('programs with a known bug', () => {
  let found = new Map<string, { program: Program; result: Comparison }>();

  beforeAll(async () => {
    found = await proofOf(ALL_TRAPS, SEED);
  }, 600_000);

  for (const name of ALL_TRAPS) {
    it(`finds that ${TRAPS[name].why}`, () => {
      expect(found.get(name)).toBeDefined();
    });
  }
});
