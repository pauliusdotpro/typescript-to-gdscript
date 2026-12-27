import { beforeAll, describe, expect, it } from 'bun:test';
import { toCase, type Case, type CaseSource } from './case.ts';
import { runInJavaScript } from './js-oracle.ts';
import { runCases, type Outcome } from './run-cases.ts';
import {
  arithmetic,
  numbers,
  comparison,
  evaluationOrder,
} from './cases/arithmetic.ts';
import { precedence, truthiness, logicalValues } from './cases/precedence.ts';
import { switches, ifBlocks } from './cases/switch.ts';
import { loops } from './cases/loops.ts';
import { closures, params } from './cases/functions.ts';
import { collections } from './cases/collections.ts';
import { strings, comments } from './cases/text.ts';
import { classes, statics, enums } from './cases/classes.ts';
import { accessors } from './cases/accessors.ts';
import { gdHelpers, typesNarrowing } from './cases/helpers.ts';
import { signalsAsync, exportsOnready } from './cases/signals.ts';
import { names } from './cases/names.ts';
import { imports } from './cases/imports.ts';
import { modernTs } from './cases/unsupported.ts';
import { floatSlots } from './cases/float-slots.ts';
import { numberKinds } from './cases/number-kinds.ts';
import { typedValues } from './cases/typed-values.ts';
import { typedPlaces } from './cases/typed-places.ts';
import { scopes } from './cases/scopes.ts';

/**
 * What TypeScript means against what the converted code does in Godot, over
 * the whole language. A case passes when Godot gives the result of JavaScript,
 * or one that the docs mention, and otherwise something has to REPORT the code
 * (`reported` in the case says who). A wrong result that nobody reports is the
 * one thing that may never happen (rule 10 in AGENTS.md).
 */
const AREAS: Record<string, Record<string, CaseSource>> = {
  arithmetic,
  numbers,
  comparison,
  'evaluation-order': evaluationOrder,
  precedence,
  truthiness,
  'logical-values': logicalValues,
  switches,
  'if-blocks': ifBlocks,
  loops,
  closures,
  params,
  collections,
  strings,
  comments,
  classes,
  statics,
  enums,
  accessors,
  'float slots': floatSlots,
  'number kinds': numberKinds,
  'typed values': typedValues,
  'typed places': typedPlaces,
  scopes,
  'gd-helpers': gdHelpers,
  'types-narrowing': typesNarrowing,
  'signals-async': signalsAsync,
  'exports-onready': exportsOnready,
  names,
  imports,
  'modern-ts': modernTs,
};

const areas = Object.entries(AREAS).map(([area, sources]) => ({
  area,
  cases: Object.entries(sources).map(([id, source]) => toCase(id, source)),
}));
const cases = areas.flatMap((area) => area.cases);
let outcomes = new Map<string, Outcome>();

beforeAll(async () => {
  outcomes = await runCases(cases);
}, 180_000);

describe('converted code in Godot', () => {
  it('has one case per id', () => {
    // Windows and macOS keep one file for ids that differ in case only.
    const ids = cases.map(({ id }) => id.toLowerCase());
    expect(ids.length).toBe(new Set(ids).size);
  });

  for (const { area, cases } of areas) {
    describe(area, () => {
      for (const testCase of cases) {
        it(testCase.id, () => {
          const outcome = { ...outcomes.get(testCase.id) };
          delete outcome.warnings;
          return check(testCase, outcome);
        });
      }
    });
  }
});

async function check(testCase: Case, outcome: Outcome): Promise<void> {
  if (testCase.reported !== undefined) {
    expect(outcome).toMatchObject({ reported: testCase.reported });
    return;
  }
  if (testCase.js === false) {
    expect(outcome).toEqual({ value: testCase.expect });
    return;
  }
  const inJavaScript = await runInJavaScript(testCase);
  if (!('expect' in testCase)) {
    expect(outcome).toEqual({ value: inJavaScript });
    return;
  }
  expect(outcome).toEqual({ value: testCase.expect });
  // Else `expect` is not needed, or the docs tell of a difference that is gone.
  expect(inJavaScript).not.toEqual(testCase.expect);
  expect(testCase.doc, 'a difference the docs have to mention').toBeString();
}
