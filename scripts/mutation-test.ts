/**
 * Do the tests notice a wrong TypeScript to GDScript converter? Breaks it in one
 * place at a time (a mutant), and tells which of these no test fails for:
 *
 *   GODOT_PATH=… bun scripts/mutation-test.ts [options]
 *
 *   --count 700     how many mutants, spread over all files
 *   --seed 1        which ones
 *   --file switch   only in the files whose path contains this text
 *   --again a.json  only the mutants of an earlier run that no test noticed
 *   --out b.json    where the results go (default: only printed)
 *   --before        without the cases of tests/conformance/found/mutation.ts
 *   --workers 6     processes at a time, at most 8; only two of them run Godot
 *
 * It works on a copy in the temp folder, so files may change meanwhile. A
 * mutant goes through three steps, until a test notices it:
 *
 * 1. Convert the `ts-to-gd` fixtures and the programs of `tests/conformance`
 *    and `tests/runtime`, in a process that keeps the TypeScript program. A
 *    wrong fixture is noticed here.
 * 2. Run the programs that came out differently, as their tests do.
 * 3. Run the test files of `tests/converter` that import the broken file.
 *
 * Mutants that TypeScript refuses are left out: the build notices those.
 */
import { spawnSync } from 'child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join, relative, resolve, sep } from 'path';
import { isDeepStrictEqual, parseArgs } from 'util';
import type { Area, FeatureCase } from '../tests/conformance/feature.ts';
import type { Case, CaseSource } from '../tests/runtime/case.ts';
import type { Outcome } from '../tests/runtime/run-cases.ts';
import type * as TS from '../src/typescript/index.ts';

const ROOT = resolve(import.meta.dirname, '..');
const slashed = (path: string): string => path.split(sep).join('/');
const MUTATED_DIRS = [
  'src/converter/ts-to-gd',
  'src/converter/ts-to-gd/traps',
  'src/converter/common',
];
const COPIED = [
  ...['src', 'tests', 'typings', 'typings-overrides', 'scripts', 'docs'],
  ...['site/src', 'node_modules', 'package.json', 'bunfig.toml'],
  ...['tsconfig.json', 'SYNTAX.md', 'README.md', 'PROJECT.md', 'AGENTS.md'],
];
/** For one step of a mutant. Waiting for a free Godot doesn't count. */
const STEP_TIMEOUT = 300_000;
const MUTATION_CASES = 'tests/conformance/found/mutation.ts';

interface Mutant {
  /** `<file>:<line>:<column> <operator> <number>` */
  id: string;
  file: string;
  line: number;
  operator: string;
  start: number;
  end: number;
  /** What stands there instead. */
  text: string;
  /** What stood there, for reading. */
  was: string;
}

type Verdict =
  | 'noticed by a fixture'
  | 'noticed by a program'
  | 'noticed by a converter test'
  | 'crashes'
  | 'never finishes'
  | 'survives, same output'
  | 'survives, other output'
  | 'refused by TypeScript';

interface Found {
  verdict: Verdict;
  /** The test that noticed it, or the programs that came out differently. */
  by: string;
}

interface Result extends Mutant, Found {
  ms: number;
}

const { values: options } = parseArgs({
  args: import.meta.main ? process.argv.slice(2) : [],
  options: {
    count: { type: 'string', default: '700' },
    seed: { type: 'string', default: '1' },
    file: { type: 'string', default: '' },
    again: { type: 'string' },
    out: { type: 'string' },
    before: { type: 'boolean', default: false },
    workers: { type: 'string', default: '6' },
    role: { type: 'string', default: 'start' },
  },
});

// ---- The mutants ----

/** Every way to break a file. The type checker leaves out senseless ones. */
function mutantsOf(
  ts: typeof TS,
  source: TS.SourceFile,
  checker: TS.TypeChecker,
  file: string,
): Mutant[] {
  const found = new Map<string, Mutant>();
  const textOf = (node: TS.Node) => source.text.slice(startOf(node), node.end);
  const startOf = (node: TS.Node) => node.getStart(source);
  const lineStarts = [...source.text.matchAll(/^/gm)].map((m) => m.index);
  const put = (
    operator: string,
    node: TS.Node | [start: number, end: number],
    text: string,
  ): void => {
    const [start, end] = Array.isArray(node) ? node : [startOf(node), node.end];
    const key = `${start}-${end}-${text}`;
    const was = source.text.slice(start, end);
    if (was === text || found.has(key)) return;
    const line = lineStarts.filter((at) => at <= start).length - 1;
    const id = `${file}:${line + 1}:${start - lineStarts[line]! + 1} ${operator} ${found.size}`;
    found.set(key, {
      id,
      file,
      line: line + 1,
      operator,
      start,
      end,
      text,
      was,
    });
  };
  const typeOf = (node: TS.Node) =>
    checker.typeToString(checker.getTypeAtLocation(node));
  const isText = (node: TS.Node) =>
    /^("|string$|`)/.test(typeOf(node)) || ts.isStringLiteralLikeNode(node);
  const inMessage = (node: TS.Node): boolean => {
    for (let at = node; at.parent; at = at.parent) {
      if (ts.isCallExpression(at.parent) || ts.isNewExpression(at.parent)) {
        const { expression } = at.parent;
        if (
          /[dD]iag|Error$|report|refuse|errors\.push/.test(textOf(expression))
        )
          return true;
      }
      if (
        ts.isPropertyAssignment(at.parent) &&
        textOf(at.parent.name) === 'message'
      )
        return true;
      if (
        ts.isVariableDeclaration(at.parent) &&
        /ERROR|MESSAGE|HINT|REASON/.test(textOf(at.parent.name))
      )
        return true;
      if (ts.isBlock(at.parent)) return false;
    }
    return false;
  };

  const condition = (node: TS.Expression): void => {
    if (ts.isPrefixUnaryExpression(node)) return; // `!x` becomes `x` below
    put('negate condition', node, `!(${textOf(node)})`);
  };

  const visit = (node: TS.Node): void => {
    if (
      ts.isTypeNode(node) ||
      ts.isImportDeclaration(node) ||
      ts.isExportDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node)
    ) {
      return;
    }
    if (ts.isIfStatement(node)) {
      condition(node.expression);
      put('never take the branch', node.expression, 'false');
    } else if (ts.isConditionalExpression(node)) {
      put('always the first choice', node, `(${textOf(node.whenTrue)})`);
      put('always the second choice', node, `(${textOf(node.whenFalse)})`);
    } else if (ts.isBinaryExpression(node)) {
      binary(node);
    } else if (ts.isPrefixUnaryExpression(node)) {
      if (node.operator === ts.SyntaxKind.ExclamationToken) {
        put('drop `!`', node, `(${textOf(node.operand)})`);
      }
    } else if (ts.isExpressionStatement(node)) {
      const drops = /[dD]iagnostic|errors\.push|^report/.test(textOf(node));
      put(drops ? 'drop an error' : 'drop a statement', node, '{}');
    } else if (ts.isContinueStatement(node) || ts.isBreakStatement(node)) {
      put('drop a jump', node, '{}');
    } else if (ts.isReturnStatement(node)) {
      if (!node.expression) put('drop a jump', node, '{}');
      else if (!/^(true|false|null|undefined)$/.test(textOf(node.expression))) {
        for (const value of ['undefined', 'null', 'true', 'false', "''"]) {
          put(`return ${value}`, node.expression, value);
        }
      }
    } else if (ts.isCaseClause(node)) {
      put('drop a case', node, '');
    } else if (ts.isArrayLiteralExpression(node)) {
      dropEach(node.elements);
    } else if (ts.isObjectLiteralExpression(node)) {
      dropEach(node.properties);
    } else if (ts.isCallExpression(node)) {
      call(node);
    } else if (ts.isTemplateExpression(node)) {
      if (!inMessage(node)) template(node);
    } else if (ts.isStringLiteralLikeNode(node)) {
      string(node);
    } else if (ts.isNumericLiteral(node)) {
      put('other number', node, String(Number(node.text) + 1));
    } else if (node.kind === ts.SyntaxKind.TrueKeyword) {
      put('flip a boolean', node, 'false');
    } else if (node.kind === ts.SyntaxKind.FalseKeyword) {
      put('flip a boolean', node, 'true');
    } else if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
      if (typeOf(node.body) === 'boolean') {
        put('always true', node.body, 'true');
        put('always false', node.body, 'false');
      }
    }
    node.forEachChild(visit);
  };

  function binary(node: TS.BinaryExpression): void {
    const { left, right, operatorToken } = node;
    const swap = (to: string) =>
      put(`\`${textOf(operatorToken)}\` to \`${to}\``, operatorToken, to);
    const K = ts.SyntaxKind;
    const other: Partial<Record<TS.SyntaxKind, string>> = {
      [K.AmpersandAmpersandToken]: '||',
      [K.BarBarToken]: '&&',
      [K.EqualsEqualsEqualsToken]: '!==',
      [K.ExclamationEqualsEqualsToken]: '===',
      [K.LessThanToken]: '<=',
      [K.LessThanEqualsToken]: '<',
      [K.GreaterThanToken]: '>=',
      [K.GreaterThanEqualsToken]: '>',
      [K.MinusToken]: '+',
      [K.AmpersandToken]: '|',
    };
    const to = other[operatorToken.kind];
    if (to) swap(to);
    const text =
      operatorToken.kind === K.PlusToken && !inMessage(node) && isText(node);
    if (operatorToken.kind === K.PlusToken && !isText(node)) swap('-');
    if (
      text ||
      operatorToken.kind === K.AmpersandAmpersandToken ||
      operatorToken.kind === K.BarBarToken ||
      operatorToken.kind === K.QuestionQuestionToken
    ) {
      put('drop the right side', node, `(${textOf(left)})`);
      put('drop the left side', node, `(${textOf(right)})`);
    }
  }

  function call(node: TS.CallExpression): void {
    const { expression } = node;
    const type = typeOf(node);
    if (type !== 'void') {
      for (const argument of node.arguments) {
        if (typeOf(argument) === type || (isText(argument) && isText(node))) {
          put('skip a call', node, `(${textOf(argument)})`);
        }
      }
    }
    if (!ts.isPropertyAccessExpression(expression)) return;
    if (typeOf(expression.expression) === type) {
      put('skip a call', node, `(${textOf(expression.expression)})`);
    }
    const twin = { some: 'every', every: 'some', startsWith: 'endsWith' }[
      expression.name.text
    ];
    if (twin)
      put(`\`${expression.name.text}\` to \`${twin}\``, expression.name, twin);
  }

  function template(node: TS.TemplateExpression): void {
    // From the backtick or `}` to the `${` or backtick.
    const texts = [node.head, ...node.templateSpans.map((s) => s.literal)];
    texts.forEach((part, i) => {
      const end = part.end - (i === texts.length - 1 ? 1 : 2);
      put('drop emitted text', [startOf(part) + 1, end], '');
    });
    for (const { expression, literal } of node.templateSpans) {
      const start = source.text.lastIndexOf('${', startOf(expression));
      put('drop emitted value', [start, startOf(literal) + 1], '');
    }
  }

  function string(node: TS.StringLiteralLikeNode): void {
    if (node.text === 'error' && inMessage(node)) {
      put('error to warning', node, "'warning'");
    }
    // Long ones with spaces are messages.
    if (inMessage(node) || /\w \w+ \w/.test(node.text)) return;
    put('other string', node, node.text === '' ? "'_'" : "''");
  }

  function dropEach(list: readonly TS.Node[]): void {
    [...list].forEach((element, i, all) => {
      const next = all[i + 1];
      put(
        'drop an entry',
        [startOf(element), next ? startOf(next) : element.end],
        '',
      );
    });
  }

  source.forEachChild(visit);
  return [...found.values()];
}

/** The same numbers for a seed (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  return list
    .map((value) => ({ value, at: random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ value }) => value);
}

function broken({ file, start, end, text }: Mutant): string {
  const source = readFileSync(join(ROOT, file), 'utf-8');
  return source.slice(0, start) + text + source.slice(end);
}

// ---- Starting: a copy of the project, removed at the end ----

function startInCopy(): void {
  const copy = mkdtempSync(join(tmpdir(), 'tstogd-mutation-'));
  const absolute = (name: 'out' | 'again') =>
    options[name] ? [`--${name}`, resolve(options[name])] : [];
  try {
    for (const name of COPIED) {
      cpSync(join(ROOT, name), join(copy, name), {
        recursive: true,
        dereference: true,
      });
    }
    const args = Object.entries(options).flatMap(([name, value]) =>
      ['out', 'again', 'role', 'before'].includes(name) || value === undefined
        ? []
        : [`--${name}`, String(value)],
    );
    const { status } = spawnSync(
      process.execPath,
      [
        join(copy, 'scripts/mutation-test.ts'),
        ...[
          '--role',
          'main',
          ...args,
          ...(options.before ? ['--before'] : []),
          ...absolute('out'),
          ...absolute('again'),
        ],
      ],
      { cwd: copy, stdio: 'inherit' },
    );
    process.exitCode = status ?? 1;
  } finally {
    rmSync(copy, { recursive: true, force: true, maxRetries: 10 });
  }
}

// ---- The main process: chooses the mutants and hands them out ----

type FromWorker =
  | { kind: 'ready' }
  /** It wants a Godot, is done with it, or starts test files. */
  | { kind: 'godot' | 'godot done' | 'tests' }
  | ({ kind: 'result' } & Found);
type ToWorker = { kind: 'mutant'; mutant: Mutant } | { kind: 'godot' };

async function main(): Promise<void> {
  const started = performance.now();
  const ts = await import('../src/typescript/index.ts');
  const files = MUTATED_DIRS.flatMap((dir) =>
    readdirSync(join(ROOT, dir))
      .filter((name) => name.endsWith('.ts'))
      .map((name) => `${dir}/${name}`),
  ).filter((file) => file.includes(options.file));
  const program = ts.createProgram(
    files.map((file) => join(ROOT, file)),
    CONVERTER_OPTIONS,
  );
  const checker = ts.getTypeChecker(program);
  const random = randomFrom(Number(options.seed));
  let queue: Mutant[];
  let possible = 0;
  if (options.again) {
    const before = JSON.parse(readFileSync(options.again, 'utf-8')) as Result[];
    queue = before.filter((r) => r.verdict.startsWith('survives'));
    const moved = queue.find(
      (m) =>
        readFileSync(join(ROOT, m.file), 'utf-8').slice(m.start, m.end) !==
        m.was,
    );
    if (moved) throw new Error(`${moved.file} has changed since that run`);
  } else {
    const all = files.map((file) =>
      shuffled(
        mutantsOf(ts, program.getSourceFile(join(ROOT, file))!, checker, file),
        random,
      ),
    );
    possible = all.flat().length;
    // In proportion to what there is to break, and five for the smallest.
    const share = Number(options.count) / possible;
    queue = shuffled(
      all.flatMap((list) => list.slice(0, Math.max(5, list.length * share))),
      random,
    );
  }
  ts.closeTypeScript();
  // Goes first. No test may fail for it, or the others prove nothing.
  queue.push({ ...queue[0]!, id: UNCHANGED, start: 0, end: 0, text: '' });
  console.log(
    `${queue.length - 1} mutants${possible ? ` of ${possible}` : ''}`,
  );

  const results: Result[] = [];
  const waiting: (() => void)[] = [];
  let godots = 0;
  const nextGodot = () => {
    while (godots < 2 && waiting.length > 0) {
      godots++;
      waiting.shift()!();
    }
  };

  const save = () => {
    if (options.out)
      writeFileSync(options.out, JSON.stringify(results, null, 1));
  };

  /** One worker process, and another one when a mutant hangs it. */
  const work = async (): Promise<void> => {
    let worker: ReturnType<typeof startWorker> | undefined;
    for (let mutant = queue.pop(); mutant; mutant = queue.pop()) {
      worker ??= startWorker();
      const current = worker;
      await current.ready;
      const since = performance.now();
      const found = await current.run(mutant);
      if (!found) {
        await current.stop();
        worker = undefined;
      }
      const { verdict, by } = found ?? {
        verdict: 'never finishes' as const,
        by: '',
      };
      if (mutant.id === UNCHANGED) {
        if (verdict === 'survives, same output') continue;
        console.error(`Without a mutant: ${verdict}: ${by}`);
        process.exit(1);
      }
      const ms = Math.round(performance.now() - since);
      results.push({ ...mutant, verdict, by, ms });
      if (results.length % 50 === 0) {
        save();
        console.log(
          `${results.length} done, ${queue.length} left, ${seconds(started)} s`,
        );
      }
    }
    await worker?.stop();
  };

  function startWorker() {
    let holds = false;
    let answer: (found: Found | undefined) => void;
    let ready: () => void;
    const isReady = new Promise<void>((done) => (ready = done));
    let timer: Timer | undefined;
    const startTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => answer(undefined), STEP_TIMEOUT);
    };
    const release = () => {
      if (holds) godots--;
      holds = false;
      nextGodot();
    };
    const child = Bun.spawn(
      [
        process.execPath,
        import.meta.filename,
        ...['--role', 'worker'],
        ...(options.before ? ['--before'] : []),
      ],
      {
        cwd: ROOT,
        stdio: ['ignore', 'inherit', 'inherit'],
        ipc(message: FromWorker) {
          if (message.kind === 'ready') ready();
          else if (message.kind === 'tests') clearTimeout(timer);
          else if (message.kind === 'godot done') {
            release();
            startTimer();
          } else if (message.kind === 'godot') {
            clearTimeout(timer);
            waiting.push(() => {
              if (child.exitCode !== null || child.killed) {
                godots--;
                return;
              }
              holds = true;
              startTimer();
              child.send({ kind: 'godot' } satisfies ToWorker);
            });
            nextGodot();
          } else if (message.kind === 'result') answer(message);
        },
        onExit() {
          release();
          ready();
          answer?.(undefined);
        },
      },
    );
    return {
      ready: isReady,
      run(mutant: Mutant) {
        return new Promise<Found | undefined>((done) => {
          answer = (found) => {
            clearTimeout(timer);
            done(found);
          };
          startTimer();
          if (child.exitCode !== null) answer(undefined);
          else child.send({ kind: 'mutant', mutant } satisfies ToWorker);
        });
      },
      async stop() {
        child.kill();
        await child.exited;
      },
    };
  }

  const workers = Math.min(8, Number(options.workers), queue.length);
  await Promise.all(Array.from({ length: workers }, work));
  save();
  report(results);
  console.log(`\n${seconds(started)} s`);
}

const UNCHANGED = 'unchanged';

const seconds = (since: number) =>
  Math.round((performance.now() - since) / 1000);

function report(results: readonly Result[]): void {
  const valid = results.filter((r) => r.verdict !== 'refused by TypeScript');
  const survived = (list: readonly Result[]) =>
    list.filter((r) => r.verdict.startsWith('survives'));
  const row = (name: string, list: readonly Result[]) => {
    const left = survived(list).length;
    const score = Math.round((100 * (list.length - left)) / list.length);
    console.log(
      `${name.padEnd(28)}${[list.length, list.length - left, left, `${score}%`]
        .map((cell) => String(cell).padStart(10))
        .join('')}`,
    );
  };
  for (const { id, was, text, verdict, by } of survived(valid).sort((a, b) =>
    a.id.localeCompare(b.id, 'en', { numeric: true }),
  )) {
    const short = (code: string) => code.replace(/\s+/g, ' ').slice(0, 160);
    console.log(`\n${id}\n  ${verdict}${by && `: ${by}`}`);
    console.log(`  - ${short(was)}\n  + ${short(text)}`);
  }
  console.log(`\n${'file'.padEnd(28)}   mutants   noticed  survived     score`);
  for (const file of [...new Set(valid.map((r) => r.file))].sort()) {
    const own = valid.filter((r) => r.file === file);
    row(file.replace(/^.*converter\//, ''), own);
  }
  row('all', valid);
  for (const verdict of new Set(results.map((r) => r.verdict))) {
    const { length } = results.filter((r) => r.verdict === verdict);
    console.log(`${String(length).padStart(5)} ${verdict}`);
  }
}

// ---- A worker: keeps the programs, and tries one mutant after the other ----

/** What the build uses, as far as it matters for finding type errors. */
const CONVERTER_OPTIONS = {
  target: 99,
  module: 199,
  moduleResolution: 99,
  lib: ['lib.es2022.d.ts'],
  types: ['node'],
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  allowImportingTsExtensions: true,
} satisfies TS.RawCompilerOptions;

/** The parts of the converter and its tests that a mutant is built into. */
type Converter = Pick<
  typeof import('../src/converter/ts-to-gd/index.ts'),
  'convertTsToGd'
> &
  Pick<typeof import('../tests/runtime/run-cases.ts'), 'runCases'> &
  Pick<typeof import('../tests/conformance/run.ts'), 'runAreas' | 'problemsOf'>;

const BUILT_IN = [
  ...MUTATED_DIRS,
  'tests/runtime/run-cases.ts',
  'tests/conformance/run.ts',
].map((path) => slashed(join(ROOT, path)));

const requireFile = createRequire(import.meta.url);

/**
 * The converter in a scope of its own, so that none of its caches has seen
 * another mutant. All it imports from elsewhere is shared, above all the
 * TypeScript compiler with the programs in it. No `import()`: a module stays in
 * memory for good, and with it what its caches hold.
 */
async function load(mutant?: Mutant): Promise<Converter> {
  const entry = join(ROOT, 'mutant.ts');
  const built = await Bun.build({
    entrypoints: [entry],
    files: {
      [entry]: `
export { convertTsToGd } from './src/converter/ts-to-gd/index.ts';
export { runCases } from './tests/runtime/run-cases.ts';
export { problemsOf, runAreas } from './tests/conformance/run.ts';`,
    },
    target: 'node',
    format: 'cjs',
    plugins: [
      {
        name: 'mutant',
        setup(build) {
          build.onResolve({ filter: /./ }, ({ path, importer }) => {
            if (!importer) return undefined;
            if (!path.startsWith('.')) return { path, external: true };
            const file = slashed(resolve(dirname(importer), path));
            return BUILT_IN.some((dir) => file.startsWith(dir))
              ? { path: file }
              : { path: file, external: true };
          });
          build.onLoad({ filter: /run(-cases)?\.ts$|converter/ }, (file) => {
            const { path } = file;
            const own = mutant && resolve(ROOT, mutant.file) === resolve(path);
            const text = own ? broken(mutant) : readFileSync(path, 'utf-8');
            return {
              // It has to stay the folder of the source.
              contents: text.replaceAll(
                'import.meta.dirname',
                JSON.stringify(dirname(path)),
              ),
              loader: 'ts',
            };
          });
        },
      },
    ],
  });
  const module = { exports: {} };
  const run = new Function(
    'exports',
    'require',
    'module',
    await built.outputs[0]!.text(),
  ) as (exports: object, require: NodeJS.Require, module: object) => void;
  run(module.exports, requireFile, module);
  return module.exports as Converter;
}

interface Program {
  testCase: Case;
  /** For one of `tests/conformance`: where it belongs. */
  of?: { area: string; feature: string; name: string; declared: FeatureCase };
}

/** The programs of the tests; each list shares a TypeScript program there, too. */
async function testPrograms(): Promise<Program[][]> {
  const { AREAS } = await import('../tests/conformance/areas/index.ts');
  const { toCase } = await import('../tests/runtime/case.ts');
  const { writeProgram } = await import('../tests/runtime/fuzz/programs.ts');
  const conformance = new Map<string, Program>();
  const areaOf = new Map<string, string>();
  const add = (feature: string, name: string, declared: FeatureCase) => {
    const id = `${feature}_${name}`;
    const area = areaOf.get(feature)!;
    const of = { area, feature, name, declared };
    conformance.set(id, { testCase: toCase(id, declared), of });
  };
  for (const [area, { features }] of Object.entries(AREAS)) {
    for (const [feature, { cases }] of Object.entries(features)) {
      areaOf.set(feature, area);
      for (const [name, declared] of Object.entries(cases)) {
        add(feature, name, declared);
      }
    }
  }
  // The list of finds that mutants led to, also while it is not in the areas.
  const { found } = existsSync(join(ROOT, MUTATION_CASES))
    ? ((await import(join(ROOT, MUTATION_CASES))) as {
        found: { feature: string; name: string; case: FeatureCase }[];
      })
    : { found: [] };
  for (const { feature, name, case: declared } of found) {
    if (options.before) conformance.delete(`${feature}_${name}`);
    else add(feature, name, declared);
  }
  const runtime: Program[] = [];
  const folder = join(ROOT, 'tests/runtime/cases');
  for (const file of readdirSync(folder)) {
    const lists = (await import(join(folder, file))) as object;
    for (const list of Object.values(lists) as Record<string, CaseSource>[]) {
      for (const [id, source] of Object.entries(list)) {
        runtime.push({ testCase: toCase(id, source) });
      }
    }
  }
  const generated = Array.from({ length: 300 }, (_, i) => ({
    testCase: writeProgram(i + 1),
  }));
  return [[...conformance.values()], runtime, generated];
}

/** The ids of the programs whose test fails with this converter. */
async function failing(
  converter: Converter,
  programs: readonly Program[],
  right: ReadonlyMap<string, Outcome>,
): Promise<string[]> {
  if (programs.length === 0) return [];
  if (!programs[0]!.of) {
    const outcomes = await converter.runCases(programs.map((p) => p.testCase));
    return programs
      .map(({ testCase }) => testCase.id)
      .filter((id) => {
        const [before, now] = [right.get(id), outcomes.get(id)];
        return before?.reported
          ? now?.reported !== before.reported
          : !isDeepStrictEqual(now, before);
      });
  }
  const { AREAS } = await import('../tests/conformance/areas/index.ts');
  const areas: Record<string, Area> = {};
  for (const { of } of programs) {
    const { area, feature, name, declared } = of!;
    const { features } = (areas[area] ??= { ...AREAS[area]!, features: {} });
    features[feature] ??= { name: feature, cases: {} };
    features[feature].cases[name] = declared;
  }
  const results = await converter.runAreas(areas);
  return results
    .filter((result) => converter.problemsOf(result).length > 0)
    .map(({ id }) => id);
}

async function worker(): Promise<void> {
  const ts = await import('../src/typescript/index.ts');
  const { COMPILER_OPTIONS } = await import('../src/browser/index.ts');
  const { createTsProgram } = await import('../src/parser/typescript/index.ts');
  const { collectTsDiagnostics } =
    await import('../src/checker/ts-diagnostics.ts');
  const harness = await import('../tests/converter/fixture-harness.ts');
  const send = (message: FromWorker) => process.send!(message);

  // The fixtures of `ts-to-gd.test.ts`.
  const fixtures = join(ROOT, 'tests/fixtures/ts-to-gd');
  const fixtureProgram = createTsProgram({
    rootDir: fixtures,
    files: [],
    tsConfigPath: join(fixtures, 'tsconfig.json'),
  });
  const wrongFixture = ({ convertTsToGd }: Converter) =>
    harness.listFixtures(fixtures).find((name) => {
      const { code, diagnostics } = convertTsToGd({
        filePath: join(fixtures, `${name}.ts`),
        rootDir: fixtures,
        program: fixtureProgram,
      });
      const expected = readFileSync(join(fixtures, `${name}.gd`), 'utf-8');
      return (
        harness.normalize(code) !== harness.normalize(expected) ||
        diagnostics.some(harness.isProblemDiagnostic) !==
          harness.FIXTURES_EXPECTING_DIAGNOSTICS.has(name)
      );
    });

  // The programs that run in Godot.
  const rootDir = resolve('/cases');
  const pathOf = (name: string) => join(rootDir, `${name}.ts`);
  const suites = (await testPrograms()).map((programs) => {
    const texts = new Map(
      programs.flatMap(({ testCase: { id, source, files } }) =>
        Object.entries({ [id]: source, ...files }).map(
          ([file, text]) => [pathOf(file), text] as const,
        ),
      ),
    );
    const program = ts.createProgram(
      [join(ROOT, 'typings/index.d.ts'), ...texts.keys()],
      COMPILER_OPTIONS,
      texts,
    );
    const mistyped = new Set(
      collectTsDiagnostics(program, rootDir).map(({ file }) => file),
    );
    return { programs, program, mistyped };
  });
  type TestSuite = (typeof suites)[number];

  /** What the test of a program can see: its errors, or else its code. */
  const seenOf = (
    { convertTsToGd }: Converter,
    { program, mistyped }: TestSuite,
    { testCase: { id, files } }: Program,
  ): string => {
    const paths = [id, ...Object.keys(files)].map(pathOf);
    const converted = paths.map((filePath) =>
      convertTsToGd({ filePath, rootDir, program }),
    );
    const said = converted
      .flatMap((c) => c.diagnostics)
      .map(({ severity, message }) => `${severity}: ${message}`);
    const errors = said.filter((text) => /^(type-)?error/.test(text));
    if (errors.length > 0) return errors.join('\n');
    if (paths.some((path) => mistyped.has(path))) return 'refused';
    return [...converted.map((c) => c.code), ...said].join('\n');
  };

  const intact = await load();
  if (wrongFixture(intact)) throw new Error('A fixture fails without a mutant');
  const seen = new Map(
    suites.flatMap((suite) =>
      suite.programs.map((p) => [p, seenOf(intact, suite, p)] as const),
    ),
  );
  const right = new Map<string, Outcome>();

  let godotIsFree: () => void;
  const inGodot = async <T>(run: () => Promise<T>): Promise<T> => {
    const free = new Promise<void>((done) => (godotIsFree = done));
    send({ kind: 'godot' });
    await free;
    try {
      return await run();
    } finally {
      send({ kind: 'godot done' });
    }
  };

  /** A program whose test fails, and doesn't without the mutant. */
  const noticing = (
    converter: Converter,
    programs: readonly Program[],
  ): Promise<string | undefined> =>
    inGodot(async () => {
      if (!programs[0]!.of) {
        const fresh = programs.filter((p) => !right.has(p.testCase.id));
        const outcomes = await intact.runCases(fresh.map((p) => p.testCase));
        for (const [id, outcome] of outcomes) right.set(id, outcome);
      }
      const ids = await failing(converter, programs, right);
      const anyway = await failing(
        intact,
        programs.filter((p) => p.of && ids.includes(p.testCase.id)),
        right,
      );
      return ids.find((id) => !anyway.includes(id));
    });

  const typeErrorsOf = (mutant: Mutant): string[] => {
    const path = join(ROOT, mutant.file);
    const program = ts.createProgram([path], CONVERTER_OPTIONS, [
      [path, broken(mutant)],
    ]);
    try {
      return [
        ...program.getSyntacticDiagnostics(path),
        ...program.getSemanticDiagnostics(path),
      ].map((d) => ts.flattenDiagnosticMessage(d, ' '));
    } finally {
      (program as TS.Program & { dispose(): void }).dispose();
    }
  };

  const testFiles = converterTests();

  const judge = async (mutant: Mutant): Promise<Found> => {
    const [typeError] = typeErrorsOf(mutant);
    if (typeError) return { verdict: 'refused by TypeScript', by: typeError };
    let converter: Converter;
    const different: string[] = [];
    try {
      converter = await load(mutant);
      const fixture = wrongFixture(converter);
      if (fixture) return { verdict: 'noticed by a fixture', by: fixture };
      for (const suite of suites) {
        // A few first: mostly one of them tells already.
        let batch: Program[] = [];
        let size = 30;
        for (const p of suite.programs) {
          if (seenOf(converter, suite, p) !== seen.get(p)) batch.push(p);
          const isLast = p === suite.programs.at(-1);
          if (batch.length === 0 || (batch.length < size && !isLast)) continue;
          const by = await noticing(converter, batch);
          if (by) return { verdict: 'noticed by a program', by };
          different.push(...batch.map(({ testCase }) => testCase.id));
          batch = [];
          size = 500;
        }
      }
    } catch (error) {
      const isMutant = !(error instanceof ts.TypeScriptStopped);
      if (!isMutant || /^Error: Godot /.test(String(error))) throw error;
      return { verdict: 'crashes', by: String(error) };
    }

    const env = {
      ...process.env,
      MUTANT_FILE: slashed(join(ROOT, mutant.file)),
      MUTANT_TEXT: broken(mutant),
    };
    for (const godot of [false, true]) {
      const files = testFiles
        .filter((t) => t.godot === godot && t.imports.has(mutant.file))
        .map((t) => `./${t.file}`);
      if (files.length === 0) continue;
      const run = () => {
        send({ kind: 'tests' });
        return failingTest(files, env);
      };
      const failed = godot ? await inGodot(run) : await run();
      if (failed === NEVER) return { verdict: 'never finishes', by: files[0]! };
      if (failed !== undefined) {
        return { verdict: 'noticed by a converter test', by: failed };
      }
    }
    if (different.length === 0) {
      return { verdict: 'survives, same output', by: '' };
    }
    const some = different.slice(0, 3).join(', ');
    return {
      verdict: 'survives, other output',
      by: `${different.length} programs, such as ${some}`,
    };
  };

  process.on('message', (message: ToWorker) => {
    if (message.kind === 'godot') godotIsFree();
    else {
      judge(message.mutant).then(
        (found) => send({ kind: 'result', ...found }),
        (error: unknown) => {
          console.error(message.mutant.id, error);
          process.exit(1);
        },
      );
    }
  });
  send({ kind: 'ready' });
}

const NEVER = 'never finishes';

/** The name of the first test that fails, if one does. */
async function failingTest(
  files: readonly string[],
  env: Record<string, string | undefined>,
): Promise<string | undefined> {
  const run = Bun.spawn(
    [
      ...[process.execPath, 'test', '--bail', '--timeout', '30000'],
      ...['--preload', './tests/setup.ts'],
      ...['--preload', import.meta.filename],
      ...files,
    ],
    {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: STEP_TIMEOUT,
    },
  );
  const output = await new Response(run.stderr).text();
  if ((await run.exited) === 0) return undefined;
  if (run.killed && run.signalCode) return NEVER;
  return /^\(fail\) (.*?)( \[.*)?$/m.exec(output)?.[1] ?? output.slice(-300);
}

/** The tests of the converter, with every file of the project they import. */
function converterTests(): {
  file: string;
  godot: boolean;
  imports: Set<string>;
}[] {
  const transpiler = new Bun.Transpiler({ loader: 'ts' });
  const importsOf = new Map<string, string[]>();
  const collect = (path: string, into: Set<string>): Set<string> => {
    let direct = importsOf.get(path);
    if (!direct) {
      direct = transpiler
        .scanImports(readFileSync(path, 'utf-8'))
        .filter((i) => i.path.startsWith('.'))
        .map((i) => resolve(dirname(path), i.path).replace(/\.js$/, '.ts'))
        .filter((file) => file.endsWith('.ts'));
      importsOf.set(path, direct);
    }
    for (const file of direct) {
      const name = slashed(relative(ROOT, file));
      if (into.has(name)) continue;
      into.add(name);
      collect(file, into);
    }
    return into;
  };
  return (
    readdirSync(join(ROOT, 'tests/converter'))
      // The fixtures have been compared by then.
      .filter(
        (name) => name.endsWith('.test.ts') && name !== 'ts-to-gd.test.ts',
      )
      .map((name) => {
        const file = `tests/converter/${name}`;
        const text = readFileSync(join(ROOT, file), 'utf-8');
        return {
          file,
          godot: /GodotProject|validateGd|resolveGodotPath/.test(text),
          imports: collect(join(ROOT, file), new Set()),
        };
      })
  );
}

// ---- In the tests of a mutant: the broken file instead of the real one ----

function breakFile(file: string, text: string): void {
  Bun.plugin({
    name: 'mutant',
    setup(build) {
      const name = file.slice(file.lastIndexOf('/') + 1).replaceAll('.', '\\.');
      build.onLoad({ filter: new RegExp(`${name}$`) }, ({ path }) => ({
        contents: slashed(path) === file ? text : readFileSync(path, 'utf-8'),
        loader: 'ts',
      }));
    },
  });
}

if (!import.meta.main) {
  const { MUTANT_FILE, MUTANT_TEXT } = process.env;
  if (MUTANT_FILE !== undefined) breakFile(MUTANT_FILE, MUTANT_TEXT ?? '');
} else if (options.role === 'worker') await worker();
else if (options.role === 'main') {
  await main();
  process.exit();
} else startInCopy();
