/**
 * Runs a test suite written by others through tstogd, and compares what Godot
 * computes with JavaScript:
 *
 *   bun tests/conformance/corpus/run.ts <test262|typescript> <checkout> [filter]
 *     [--out <folder>] [--depth <folders>] [--batch <tests>]
 *
 * `filter` is a part of the path. The results of every test go to
 * `results.jsonl` in the `--out` folder, by default next to the checkout, and
 * the tables to `report.md`. Needs Godot, as in `GODOT_PATH`.
 */
import { spawn } from 'child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { parseArgs } from 'util';
import { resolveGodotPath } from '../../../src/config/index.ts';
import {
  describeFailure,
  killTree,
  runGodot,
} from '../../../src/godot-validate/run-godot.ts';
import {
  group,
  reducedSummary,
  secondVerdict,
  table,
  tally,
  top,
  type Tally,
} from './report.ts';
import { listTests, typescriptErrorTests, type SuiteName } from './suites.ts';
import type { Batch, TestResult } from './worker.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    depth: { type: 'string', default: '3' },
    batch: { type: 'string', default: '120' },
  },
});
const [suite, checkout, filter] = positionals as [
  SuiteName,
  string,
  string | undefined,
];
if ((suite !== 'test262' && suite !== 'typescript') || !checkout) {
  console.error(
    'Usage: bun tests/conformance/corpus/run.ts <test262|typescript> <checkout> [filter]',
  );
  process.exit(2);
}
const out = resolve(
  values.out ?? join(dirname(resolve(checkout)), `results-${suite}`),
);
/** Two of them can run Godot at once. */
const WORKERS = Number(process.env['CORPUS_WORKERS'] ?? 2);
/** Without any progress. */
const WORKER_TIMEOUT = Number(process.env['CORPUS_TIMEOUT'] ?? 40_000);

const version = await runGodot(resolveGodotPath(), ['--version'], {
  timeoutMs: 20_000,
});
if (version.failure) throw new Error(describeFailure('at all', version));

const errorTests =
  suite === 'typescript' ? typescriptErrorTests(checkout) : new Set<string>();
const tests = listTests(suite, resolve(checkout), filter).map((test) => ({
  ...test,
  isErrorTest: errorTests.has(test.path.replace(/^.*\/|\.tsx?$/g, '')),
}));
if (tests.length === 0) throw new Error('No test matches');

const queue: Batch[] = [];
const size = Number(values.batch);
for (let first = 0; first < tests.length; first += size)
  queue.push({ first, tests: tests.slice(first, first + size) });

// The first results come from everywhere.
const STRIDE = 17;
queue.sort(
  (a, b) =>
    ((a.first / size) % STRIDE) - ((b.first / size) % STRIDE) ||
    a.first - b.first,
);
mkdirSync(out, { recursive: true });
const partial = join(out, 'partial.jsonl');
writeFileSync(partial, '');
const temporary = mkdtempSync(join(tmpdir(), 'tstogd-corpus-run-'));
const results: TestResult[] = [];
let batches = 0;

interface Stopped {
  /** The test at fault, by its place in the batch, when that is known. */
  at?: number;
  why: string;
}

async function runBatch(batch: Batch): Promise<TestResult[] | Stopped> {
  const file = join(temporary, `${batches++}.json`);
  const [output, progress] = [`${file}.out`, `${file}.at`];
  writeFileSync(file, JSON.stringify(batch));
  writeFileSync(progress, '');
  const worker = join(import.meta.dirname, 'worker.ts');
  const child = spawn(
    process.execPath,
    [worker, suite, file, output, progress],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let errors = '';
  child.stderr.on(
    'data',
    (data: Buffer) => (errors = (errors + data.toString()).slice(-2000)),
  );
  let hangs = false;
  const timer = setInterval(() => {
    if (Date.now() - statSync(progress).mtimeMs < WORKER_TIMEOUT) return;
    hangs = true;
    void killTree(child);
  }, 5000);
  const code = await new Promise((done) => child.on('close', done));
  clearInterval(timer);
  if (code === 0 && existsSync(output))
    return JSON.parse(readFileSync(output, 'utf8')) as TestResult[];
  const at = readFileSync(progress, 'utf8');
  return {
    at: at ? Number(at) : undefined,
    why: hangs
      ? 'it never ends'
      : (/^\w*[Ee]rror.*$/m.exec(errors)?.[0] ?? `code ${String(code)}`),
  };
}

const skipped = (path: string, why: string): TestResult => {
  console.error(`${path} stops the process: ${why}`);
  return {
    path,
    verdict: 'skipped',
    skip: 'stops this script',
    second: [],
    reduced: [],
    dropped: 0,
  };
};

async function work(): Promise<void> {
  for (let batch = queue.shift(); batch; batch = queue.shift()) {
    if (batch.tests.length === 0) continue;
    const done = await runBatch(batch);
    const { first, tests: all } = batch;
    if (Array.isArray(done)) {
      results.push(...done);
      appendFileSync(
        partial,
        done.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
    } else if (done.at !== undefined || all.length === 1) {
      const at = done.at ?? 0;
      results.push(skipped(all[at]!.path, done.why));
      queue.unshift(
        { first: first + at + 1, tests: all.slice(at + 1) },
        { first, tests: all.slice(0, at) },
      );
    } else {
      // The one at fault ends up alone.
      const middle = Math.ceil(all.length / 2);
      queue.unshift(
        { first, tests: all.slice(0, middle) },
        { first: first + middle, tests: all.slice(middle) },
      );
    }
    console.error(`${results.length} of ${tests.length}`);
  }
}

try {
  await Promise.all(Array.from({ length: WORKERS }, work));
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
results.sort((a, b) => (a.path < b.path ? -1 : 1));

const depth = Number(values.depth);
const groups = group(results, depth);
const summary = (t: Tally): string => {
  const percent = (n: number) =>
    `${n} (${((100 * n) / (t.adaptable || 1)).toFixed(1)}%)`;
  const refused = t.refused.converter + t.refused.typescript + t.refused.godot;
  return [
    `Of ${t.total} tests, ${t.adaptable} can be judged. Of those:`,
    `- refused ${percent(refused)}: converter ${t.refused.converter}, TypeScript ${t.refused.typescript}, Godot ${t.refused.godot}`,
    `- passed ${percent(t.passed)}, ${t.empty} of them without anything to compare`,
    `- silently wrong ${percent(t.silent)}`,
    `- a difference or an error, with a warning ${percent(t.warned)}`,
    `- fails in Godot ${percent(t.fails)}`,
    '',
    'Most frequent reasons to refuse:',
    ...top(t.reasons, 25).map(([reason, count]) => `- ${count}: ${reason}`),
  ].join('\n');
};
const first = tally(results, (r) => r);
const report = [
  `# ${suite}${filter ? `, only ${filter}` : ''}`,
  '## As they are',
  summary(first),
  'Not judged:',
  top(first.skips, 40)
    .map(([reason, count]) => `- ${count}: ${reason}`)
    .join('\n'),
  table(groups, (r) => r),
  '## With types and names of Godot (second pass)',
  summary(tally(results, secondVerdict)),
  table(groups, secondVerdict),
  '## Without the statements that have an error (third pass)',
  reducedSummary(results),
].join('\n\n');
mkdirSync(out, { recursive: true });
writeFileSync(
  join(out, 'results.jsonl'),
  results.map((r) => JSON.stringify(r)).join('\n') + '\n',
);
writeFileSync(join(out, 'report.md'), `${report}\n`);
console.log(report);
console.log(`\nDetails: ${join(out, 'results.jsonl')}`);
process.exit(0);
