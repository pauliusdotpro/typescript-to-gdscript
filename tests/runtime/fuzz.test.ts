import { beforeAll, describe, expect, it } from 'bun:test';
import { runCases, type Outcome } from './run-cases.ts';
import { writeProgram } from './fuzz/programs.ts';

/**
 * Generated programs: random expressions that go from place to place. Each one
 * is computed while it is written, so it knows what Godot has to give. `1` and
 * `1.0` are different results there, which JavaScript couldn't tell.
 *
 * Always the same programs, so a failure is one of the change at hand. To look
 * for new ones, run other seeds: `FUZZ_SEED=5000 FUZZ_COUNT=2000 bun test
 * tests/runtime/fuzz.test.ts`.
 */
const SEED = Number(process.env['FUZZ_SEED'] ?? 1);
const COUNT = Number(process.env['FUZZ_COUNT'] ?? 300);

const programs = Array.from({ length: COUNT }, (_, i) =>
  writeProgram(SEED + i),
);
let outcomes = new Map<string, Outcome>();

beforeAll(async () => {
  outcomes = await runCases(programs);
}, 600_000);

/** The writer of the programs knows no `-0`. */
const signless = (outcome: Outcome | undefined): unknown =>
  outcome && JSON.parse(JSON.stringify(outcome).replaceAll('"<-0>"', '0'));

describe('generated programs in Godot', () => {
  it('writes the same program for a seed', () => {
    expect(writeProgram(SEED)).toEqual(programs[0]!);
  });

  for (const program of programs) {
    it(program.id, () => {
      const outcome = signless(outcomes.get(program.id));
      expect(outcome, program.source).toEqual({
        value: program.expect,
      });
    });
  }
});
