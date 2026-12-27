import ts from 'typescript-6';
import { dirname, join } from 'path';
import { Adapter } from './adapt.ts';
import { runJs, sameRecords, withoutTypes, type Records } from './oracle.ts';
import type { AdaptOptions, Observed } from './rewrite.ts';
import { isAmbient } from './scopes.ts';
import type { Preparation, SuiteName } from './suites.ts';
import type { Typing } from './types.ts';

/** One adapted form of a test. */
export interface Variant {
  /** The class and the file, `T_<number>_<variant>`. */
  name: string;
  godot: string;
}

export interface Prepared {
  /** Why it can't be judged. */
  skip?: string;
  /** It isn't valid TypeScript, whatever the types. */
  syntaxError?: string;
  expected?: Records;
  /** The first is the test as it stands, the others belong to the second pass. */
  variants: Variant[];
  /** Forms that no longer do what the test does. */
  dropped: number;
  /** Statements that JavaScript can't run, for example as they use what is only declared. */
  throwing?(): Promise<Set<number>>;
  /** The test without some of its statements, or nothing when that breaks it. */
  without?(
    omit: ReadonlySet<number>,
    typing: Typing,
    name: string,
  ): Promise<Reduced | undefined>;
}

export interface Reduced extends Variant {
  expected: Records;
  statements: (number | undefined)[];
}

const SECOND_PASS: readonly Typing[] = ['missing', 'any', 'inferred'];
const LIB = dirname(ts.getDefaultLibFilePath({}));
const libs = new Map<string, ts.SourceFile | undefined>();

function parse(text: string): {
  file: ts.SourceFile;
  checker: ts.TypeChecker;
  errors: readonly ts.Diagnostic[];
} {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    lib: ['lib.es2022.d.ts'],
    types: [],
    strict: true,
  };
  // An export makes it a module, so its names don't merge with the library's.
  const file = ts.createSourceFile(
    'test.ts',
    `${text}\nexport {};\n`,
    ts.ScriptTarget.ESNext,
    true,
  );
  const host: ts.CompilerHost = {
    getSourceFile(name, target) {
      if (name === 'test.ts') return file;
      if (!libs.has(name)) {
        const lib = ts.sys.readFile(join(LIB, name.replace(/^.*[\\/]/, '')));
        libs.set(
          name,
          lib === undefined
            ? undefined
            : ts.createSourceFile(name, lib, target),
        );
      }
      return libs.get(name);
    },
    getDefaultLibFileName: () => 'lib.es2022.d.ts',
    getDefaultLibLocation: () => '',
    writeFile() {},
    getCurrentDirectory: () => '',
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (name) => name === 'test.ts',
    readFile: () => undefined,
  };
  const program = ts.createProgram(['test.ts'], options, host);
  return {
    file,
    checker: program.getTypeChecker(),
    errors: program.getSyntacticDiagnostics(file),
  };
}

export async function prepareVariants(
  suite: SuiteName,
  test: Preparation,
  id: number,
): Promise<Prepared> {
  if (test.skip && !test.isPartly)
    return { skip: test.skip, variants: [], dropped: 0 };
  const { file, checker, errors } = parse(test.text);

  const isTest262 = suite === 'test262';
  let observed = isTest262 ? [] : observedIn(file);
  const runOriginal = (text = test.text, record = observed) => {
    const ends = record.map(({ name, kind }) => {
      const value =
        kind === 'variable'
          ? name
          : kind === 'function'
            ? `${name}()`
            : `new ${name}()`;
      return `RecX.value('${name}', ${value});`;
    });
    const script = isTest262
      ? text
      : withoutTypes(`${text}\n${ends.join('\n')}`);
    return runJs(script, { finishes: test.isAsync });
  };
  let original = await runOriginal();
  if (original.error && !isTest262) {
    // A function may need the arguments TypeScript lets out of sight.
    observed = observed.filter(({ kind }) => kind === 'variable');
    original = await runOriginal();
  }
  if (errors.length > 0) {
    if (test.skip) return { skip: test.skip, variants: [], dropped: 0 };
    return {
      syntaxError: `TS${errors[0]!.code}: ${ts.flattenDiagnosticMessageText(errors[0]!.messageText, ' ')}`,
      variants: [],
      dropped: 0,
    };
  }
  const adapter = new Adapter(file, checker);
  const isAsync = test.isAsync || awaits(file);
  const cut = (
    omit: ReadonlySet<number>,
  ): { text: string; kept: Observed[] } => {
    let { text } = test;
    for (const index of omit) {
      const { end } = file.statements[index]!;
      const start = file.statements[index]!.getStart(file);
      text =
        text.slice(0, start) +
        text.slice(start, end).replace(/[^\n]/g, ' ') +
        text.slice(end);
    }
    return {
      text,
      kept: observed.filter(
        ({ name }) =>
          !file.statements.some((s, i) => omit.has(i) && declares(s, name)),
      ),
    };
  };
  const without = async (
    omit: ReadonlySet<number>,
    typing: Typing,
    name: string,
  ): Promise<Reduced | undefined> => {
    if (omit.size === file.statements.length) return undefined;
    const { text, kept } = cut(omit);
    const expected = await runOriginal(text, kept);
    if (!expected.records) return undefined;
    const adapted = adapter.adapt({
      main: name,
      typing,
      ported: true,
      throwFails: true,
      observed: kept,
      isAsync,
      omit,
    });
    const run = await runJs(withoutTypes(adapted.js), { main: name });
    if (!run.records || !sameRecords(run.records, expected.records))
      return undefined;
    return {
      name,
      godot: adapted.godot,
      expected: expected.records,
      statements: adapted.statements,
    };
  };
  const throwing = async (): Promise<Set<number>> => {
    const omit = new Set<number>();
    if (original.records || file.statements.length > 100) return omit;
    // One after the other, each time without those after it.
    const later = new Set(file.statements.keys());
    const until = Date.now() + 5000;
    for (const index of file.statements.keys()) {
      if (Date.now() > until) return new Set(file.statements.keys());
      later.delete(index);
      const { text, kept } = cut(new Set([...omit, ...later]));
      if (!(await runOriginal(text, kept)).records) omit.add(index);
    }
    return omit;
  };
  const parts = test.isAsync ? {} : { without, throwing };
  if (test.skip) return { skip: test.skip, variants: [], dropped: 0, ...parts };
  if (!original.records) {
    const reason = isTest262
      ? "doesn't pass in this JavaScript engine"
      : 'throws in JavaScript, mostly for a value that is only declared';
    return {
      skip: reason,
      variants: [],
      dropped: 0,
      ...(isTest262 ? {} : parts),
    };
  }

  const variants: Variant[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  const add = async (
    options: Pick<AdaptOptions, 'typing' | 'ported'>,
  ): Promise<void> => {
    const main = `T_${id}_${variants.length + dropped}`;
    for (const throwFails of [true, false]) {
      const adapted = adapter.adapt({
        ...options,
        main,
        throwFails,
        observed,
        isAsync,
      });
      const run = await runJs(withoutTypes(adapted.js), {
        main,
        finishes: test.isAsync && adapted.js.includes('RecX.done'),
      });
      const isSame =
        run.records !== undefined &&
        sameRecords(run.records, original.records!);
      if (!isSame && throwFails && adapted.js.includes('RecX.fail(')) continue;
      const key = adapted.godot.replaceAll(main, 'T');
      if (!isSame) dropped++;
      else if (!seen.has(key))
        variants.push({ name: main, godot: adapted.godot });
      seen.add(key);
      return;
    }
  };
  await add({ typing: 'none', ported: false });
  if (variants.length === 0)
    return { skip: 'would change its meaning as a method', variants, dropped };
  for (const typing of SECOND_PASS) await add({ typing, ported: true });
  return { expected: original.records, variants, dropped, ...parts };
}

function declares(statement: ts.Statement, name: string): boolean {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.some((d) =>
      d.name.getText().includes(name),
    );
  }
  return (
    (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) &&
    statement.name?.text === name
  );
}

/** What the test leaves behind at its top level. */
function observedIn(file: ts.SourceFile): Observed[] {
  const found = new Map<string, Observed>();
  const add = (
    name: ts.BindingName | undefined,
    kind: Observed['kind'],
  ): void => {
    if (!name) return;
    if (ts.isIdentifier(name)) found.set(name.text, { name: name.text, kind });
    else
      name.elements.forEach((e) => ts.isBindingElement(e) && add(e.name, kind));
  };
  for (const statement of file.statements) {
    if (isAmbient(statement)) continue;
    if (ts.isVariableStatement(statement)) {
      statement.declarationList.declarations.forEach((d) =>
        add(d.name, 'variable'),
      );
    } else if (ts.isFunctionDeclaration(statement) && statement.body) {
      const plain =
        !statement.asteriskToken &&
        !statement.modifiers?.some(
          (m) => m.kind === ts.SyntaxKind.AsyncKeyword,
        );
      if (plain && statement.parameters.length === 0)
        add(statement.name, 'function');
    } else if (ts.isClassDeclaration(statement)) {
      const isAbstract = statement.modifiers?.some(
        (m) => m.kind === ts.SyntaxKind.AbstractKeyword,
      );
      const needs = statement.members.some(
        (m) => ts.isConstructorDeclaration(m) && m.parameters.length > 0,
      );
      if (!isAbstract && !needs) add(statement.name, 'class');
    }
  }
  return [...found.values()];
}

/** `await` outside of any function. */
function awaits(node: ts.Node): boolean {
  if (ts.isFunctionLike(node) || ts.isClassLike(node)) return false;
  return (
    ts.isAwaitExpression(node) ||
    (ts.isForOfStatement(node) && !!node.awaitModifier) ||
    !!ts.forEachChild(node, awaits)
  );
}
