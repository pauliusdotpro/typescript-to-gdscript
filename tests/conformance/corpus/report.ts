import type { Judged, Verdict } from './judge.ts';
import type { TestResult } from './worker.ts';

export interface Tally {
  total: number;
  adaptable: number;
  refused: Record<'converter' | 'typescript' | 'godot', number>;
  passed: number;
  /** Of `passed`: it converts and loads, but checks nothing. */
  empty: number;
  silent: number;
  warned: number;
  fails: number;
  skips: Map<string, number>;
  reasons: Map<string, number>;
}

const RANK: readonly Verdict[] = [
  'silent',
  'fails',
  'warned',
  'passed',
  'refused',
];

/** The worst that any form of the test does: one silent difference is enough. */
export function secondVerdict(result: TestResult): Judged {
  return worst([result, ...result.second]) ?? result;
}

/** The tests that every form is refused of or fails: what is left without the errors. */
export function reducedSummary(results: readonly TestResult[]): string {
  const left = results.filter((r) => r.reduced.length > 0);
  const lines = RANK.map((verdict) => {
    const count = left.filter(
      ({ reduced }) => worst(reduced)?.verdict === verdict,
    ).length;
    return `- ${verdict}: ${count}`;
  });
  return [
    `${left.length} other tests run when the statements with an error are left out:`,
    ...lines,
  ].join('\n');
}

const worst = (all: readonly Judged[]): Judged | undefined =>
  RANK.map((verdict) => all.find((j) => j.verdict === verdict)).find(Boolean);

export function tally(
  results: readonly TestResult[],
  of: (r: TestResult) => Judged,
): Tally {
  const t: Tally = {
    total: results.length,
    adaptable: 0,
    refused: { converter: 0, typescript: 0, godot: 0 },
    passed: 0,
    empty: 0,
    silent: 0,
    warned: 0,
    fails: 0,
    skips: new Map(),
    reasons: new Map(),
  };
  const count = (map: Map<string, number>, key: string) =>
    map.set(key, (map.get(key) ?? 0) + 1);
  for (const result of results) {
    if (result.verdict === 'skipped') {
      count(t.skips, result.skip!);
      continue;
    }
    t.adaptable++;
    const { verdict, by, messages, source } = of(result);
    if (verdict === 'refused') {
      t.refused[by!]++;
      for (const reason of new Set(
        messages!.map((m) => `${by}: ${general(m)}`),
      ))
        count(t.reasons, reason);
    } else if (verdict !== 'skipped') {
      t[verdict]++;
      if (verdict === 'passed' && !source?.includes('RecX.')) t.empty++;
    }
  }
  return t;
}

/** The message without the names of the test. */
export function general(message: string): string {
  return message
    .replace(/ \(res:\/\/.*$/s, '')
    .replace(/T_\d+_\d+/g, 'T')
    .replace(/'[^']*'|"[^"]*"|`[^`]*`/g, (quoted) =>
      /^.(undefined|void|any|never|eval|this)?.$/.test(quoted) ? quoted : '…',
    )
    .slice(0, 110);
}

/** `language/statements/for/x.js` counts for `language/statements/for`. */
export function folderOf(path: string, depth: number): string {
  return path.split('/').slice(0, -1).slice(0, depth).join('/') || '.';
}

export function table(
  groups: Map<string, TestResult[]>,
  of: (r: TestResult) => Judged,
): string {
  const head = [
    'folder',
    'total',
    'adaptable',
    'refused: converter',
    'TypeScript',
    'Godot',
    'passed',
    'of these empty',
    'silently wrong',
    'warned',
    'fails in Godot',
    'most frequent reason',
  ];
  const lines = [...groups].map(([folder, results]) => {
    const t = tally(results, of);
    return [
      folder,
      t.total,
      t.adaptable,
      t.refused.converter,
      t.refused.typescript,
      t.refused.godot,
      t.passed,
      t.empty,
      t.silent,
      t.warned,
      t.fails,
      top(t.reasons, 1)
        .map(([r]) => r)
        .join('')
        .replaceAll('|', '\\|'),
    ];
  });
  return [head, head.map(() => '---'), ...lines]
    .map((cells) => `| ${cells.join(' | ')} |`)
    .join('\n');
}

export const top = (
  map: Map<string, number>,
  count: number,
): [string, number][] => [...map].sort((a, b) => b[1] - a[1]).slice(0, count);

export function group(
  results: readonly TestResult[],
  depth: number,
): Map<string, TestResult[]> {
  const groups = new Map<string, TestResult[]>();
  for (const result of results) {
    const folder = folderOf(result.path, depth);
    groups.set(folder, [...(groups.get(folder) ?? []), result]);
  }
  return groups;
}
