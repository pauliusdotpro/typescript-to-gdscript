import { execFileSync } from 'child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

export type SuiteName = 'test262' | 'typescript';

export interface SuiteTest {
  /** The path in the suite, which also says where it is counted. */
  path: string;
  file: string;
}

/** What the test says about itself. */
export interface Preparation {
  text: string;
  isAsync: boolean;
  /** Why it can't be judged. */
  skip?: string;
  /** Some of its statements can be, all the same. */
  isPartly?: boolean;
}

/**
 * Of test262: the language, and the built-ins whose names Godot has too, or
 * whose values every program has.
 */
const TEST262_FOLDERS = [
  'language',
  ...[
    'Array',
    'Boolean',
    'Function',
    'JSON',
    'Math',
    'Number',
    'Object',
    'String',
  ].map((n) => `built-ins/${n}`),
];

export function listTests(
  suite: SuiteName,
  checkout: string,
  filter?: string,
): SuiteTest[] {
  const root =
    suite === 'test262' ? join(checkout, 'test') : typescriptCases(checkout);
  const folders = suite === 'test262' ? TEST262_FOLDERS : ['.'];
  return folders
    .flatMap((folder) => filesIn(join(root, folder)))
    .filter((file) => !file.includes('_FIXTURE'))
    .map((file) => ({ file, path: relative(root, file).replaceAll('\\', '/') }))
    .filter(({ path }) => !filter || path.includes(filter))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

function typescriptCases(checkout: string): string {
  // TypeScript 7 keeps them in `tsc`, the older ones at the top.
  const found = [
    'tsc/testdata/tests/cases/conformance',
    'tests/cases/conformance',
  ]
    .map((path) => join(checkout, path))
    .find(existsSync);
  if (!found)
    throw new Error(`${checkout} has no conformance tests of TypeScript`);
  return found;
}

function filesIn(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .map((name) => join(folder, name))
    .flatMap((path) => (statSync(path).isDirectory() ? filesIn(path) : [path]));
}

/** The tests of TypeScript that have to give an error, by name without path. */
export function typescriptErrorTests(checkout: string): Set<string> {
  const names = execFileSync(
    'git',
    [
      '-C',
      checkout,
      'ls-tree',
      '-r',
      '--name-only',
      'HEAD',
      'tsc/testdata/baselines/reference/conformance/',
      'tests/baselines/reference/',
    ],
    { encoding: 'utf8', maxBuffer: 1 << 28 },
  ).split('\n');
  const found = new Set<string>();
  for (const name of names) {
    const match = /([^/]+?)(\([^/]*\))?\.errors\.txt$/.exec(name);
    // An error only with an old target says nothing about today's.
    if (match && !/target=es(3|5|6|2015)\)/.test(match[2] ?? ''))
      found.add(match[1]!);
  }
  return found;
}

const HARNESS = new Set([
  'compareArray.js',
  'asyncHelpers.js',
  'assert.js',
  'sta.js',
  'doneprintHandle.js',
]);

export function prepareTest262(source: string): Preparation {
  const text = source.replace(/\r\n?/g, '\n');
  const front = /\/\*---([\s\S]*?)---\*\//.exec(text)?.[1] ?? '';
  const list = (key: string): string[] => {
    const inline = new RegExp(`^${key}:\\s*\\[([^\\]]*)\\]`, 'm').exec(
      front,
    )?.[1];
    if (inline !== undefined)
      return inline
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const lines =
      new RegExp(`^${key}:\\s*\\n((?:\\s+-.*\\n?)+)`, 'm').exec(front)?.[1] ??
      '';
    return lines
      .split('\n')
      .map((s) => s.replace(/^\s*-\s*/, '').trim())
      .filter(Boolean);
  };
  const flags = list('flags');
  const helper = list('includes').find((name) => !HARNESS.has(name));
  const skip = /^negative:/m.test(front)
    ? 'must not even parse, or must end in an error'
    : flags.includes('noStrict')
      ? 'needs sloppy mode, which TypeScript modules never have'
      : flags.includes('raw')
        ? 'must run without a harness'
        : flags.includes('module')
          ? 'needs a module loader'
          : helper
            ? `needs the helper ${helper}, which inspects JavaScript objects`
            : text.includes('$262')
              ? 'needs functions of the JavaScript engine ($262)'
              : flags.includes('CanBlockIsFalse') ||
                  flags.includes('CanBlockIsTrue')
                ? 'needs threads'
                : undefined;
  return { text, isAsync: flags.includes('async'), skip };
}

export function prepareTypescript(
  source: string,
  path: string,
  isErrorTest: boolean,
): Preparation {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const files = text.match(/^\s*\/\/\s*@filename:/gim)?.length ?? 0;
  const skip =
    files > 1
      ? 'has several files'
      : !path.endsWith('.ts') ||
          /^\s*\/\/\s*@filename:.*\.(tsx|jsx?|json)\s*$/im.test(text)
        ? 'is JSX or JavaScript'
        : path.endsWith('.d.ts')
          ? 'has only declarations'
          : isErrorTest
            ? 'TypeScript itself reports an error in it'
            : undefined;
  return {
    text,
    isAsync: false,
    skip,
    isPartly: skip?.startsWith('TypeScript'),
  };
}

export const readTest = (test: SuiteTest): string =>
  readFileSync(test.file, 'utf8');
