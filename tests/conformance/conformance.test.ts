import { beforeAll, describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import * as ts from '../../src/typescript/index.ts';
import { AREAS } from './areas/index.ts';
import { REPORT_PATH, renderReport } from './report.ts';
import { problemsOf, runAreas, type Result } from './run.ts';
import { kindsIn, kindsToCover } from './syntax.ts';
import { NOT_IN_TEST262_SCOPE } from './test262-features.ts';

/**
 * Everything TypeScript has, one feature after the other, and what tstogd makes
 * of it. Each case says what happens today, also when that is wrong, so any
 * change shows: a feature that starts to work, and one that stops. The docs page
 * with the list and the percentages is made from the same results.
 */
let results: Result[] = [];

beforeAll(async () => {
  results = await runAreas(AREAS);
}, 600_000);

describe('conformance', () => {
  for (const [areaId, area] of Object.entries(AREAS)) {
    describe(area.title, () => {
      for (const [featureId, feature] of Object.entries(area.features)) {
        it(`${featureId}: ${feature.name}`, () => {
          const own = results.filter(
            (r) => r.area === areaId && r.feature === featureId,
          );
          expect(own.length).toBeGreaterThan(0);
          const problems = own.flatMap((r) =>
            problemsOf(r).map((p) => `${r.id} ${p}`),
          );
          expect(problems).toEqual([]);
        });
      }
    });
  }
});

describe('the list of features', () => {
  it('has each name once', () => {
    const ids = Object.values(AREAS).flatMap((a) => Object.keys(a.features));
    expect(ids.length).toBe(new Set(ids.map((id) => id.toLowerCase())).size);
    const caseIds = results.map((r) => r.id.toLowerCase());
    expect(caseIds.length).toBe(new Set(caseIds).size);
  });

  it('covers every kind of syntax TypeScript has', () => {
    const seen = new Set<string>();
    for (const [i, { source, declared }] of results.entries()) {
      for (const text of [source, ...Object.values(declared.files ?? {})]) {
        const file = ts.parseSourceFile(`case${i}.ts`, text);
        for (const kind of kindsIn(file)) seen.add(kind);
      }
    }
    expect(kindsToCover().filter((kind) => !seen.has(kind))).toEqual([]);
  });

  it('covers every feature test262 has', () => {
    const listed = readFileSync(
      join(import.meta.dirname, 'test262-features.txt'),
      'utf-8',
    )
      .split('\n')
      .map((line) => line.replace(/#.*/, '').trim())
      .filter(Boolean);
    expect(listed.length).toBeGreaterThan(190);
    const covered = new Set(
      Object.values(AREAS).flatMap((area) =>
        Object.values(area.features).flatMap((f) => f.test262 ?? []),
      ),
    );
    const known = new Set([...covered, ...Object.keys(NOT_IN_TEST262_SCOPE)]);
    expect(listed.filter((name) => !known.has(name))).toEqual([]);
    expect([...known].filter((name) => !listed.includes(name))).toEqual([]);
  });

  it('is the one in the docs', () => {
    const page = existsSync(REPORT_PATH)
      ? readFileSync(REPORT_PATH, 'utf-8')
      : '';
    // Else run `bun run support`.
    expect(page).toBe(renderReport(AREAS, results));
  });
});
