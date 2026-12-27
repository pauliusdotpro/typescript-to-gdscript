/**
 * Which values may come from parsed JSON.
 *
 * `runtime-type.ts` wants to be sure, as it reports. Here one way is enough:
 * giving a value types that it has already changes nothing. So this follows a
 * value through every variable, field, parameter and result it may go through
 * without a type, all over the project.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { mayNameJson } from './json-names.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { isStoredValue, storedValues } from './stored-values.ts';
import type { TypeSource } from './value-kind.ts';

/** What this needs of a conversion, or of a program without one. */
export interface JsonContext extends TypeSource {
  readonly ctx: TypeSource['ctx'] & { readonly program: ts.Program };
}

/** `JSON.parse_string()`, and the `data` of a `JSON` object. */
export function isJsonMember(d: ts.Declaration): boolean {
  const name = ts.getNameOfDeclaration(d)?.getText();
  return (
    isAmbient(d) &&
    (name === 'parse_string' || name === 'data' || name === 'get_data') &&
    ts.isClassDeclaration(d.parent) &&
    d.parent.name?.text === 'JSON'
  );
}

const handing = new WeakMap<ts.Program, ReadonlySet<string>>();

/**
 * Methods that hand out what is in an array or a dictionary, or a copy of it: by
 * the typings, those that give more than a number, a text or a boolean.
 */
function passesOn({ program }: JsonContext['ctx'], method: string): boolean {
  let names = handing.get(program);
  if (!names) {
    const found = new Set<string>();
    for (const path of program.getSourceFileNames()) {
      if (!/\/(Array|Dictionary)\.d\.ts$/.test(path)) continue;
      const visit = (node: ts.Node): void => {
        if (
          (ts.isMethodSignatureDeclaration(node) ||
            ts.isMethodDeclaration(node)) &&
          !/^(void|int|float|number|string|boolean)$/.test(
            node.type?.getText() ?? 'void',
          )
        ) {
          found.add(node.name.getText());
        }
        node.forEachChild(visit);
      };
      program.getSourceFile(path)?.forEachChild(visit);
    }
    handing.set(program, (names = found));
  }
  return names.has(method);
}

/** Answers per declaration, null for one that is being worked out. */
const answers = new WeakMap<ts.Program, Map<ts.Node, boolean | null>>();
let isInCycle = false;

function once(t: JsonContext, node: ts.Node, find: () => boolean): boolean {
  const { program } = t.ctx;
  let known = answers.get(program);
  if (!known) answers.set(program, (known = new Map()));
  const answer = known.get(node);
  if (answer === null) isInCycle = true;
  if (answer !== undefined) return answer ?? false;
  known.set(node, null);
  const wasInCycle = isInCycle;
  isInCycle = false;
  const found = find();
  // A "no" that rests on an open question is asked again.
  if (found || !isInCycle) known.set(node, found);
  else known.delete(node);
  isInCycle ||= wasInCycle;
  return found;
}

/** `any` and `unknown`: nothing has said what it is yet. */
export function isUntyped(t: TypeSource, node: ts.Node): boolean {
  const type = t.ctx.checker.getTypeAtLocation(node);
  return !!(type.flags & ts.TypeFlags.AnyOrUnknown) && !type.isErrorType();
}

/**
 * True for a value without a type that may be parsed JSON, or a part of it. A
 * cast to a type converts what the type says, so what is left is untyped:
 * `(JSON.parse_string(text) as Record<string, any>)['ids']`.
 */
export function mayBeJson(t: JsonContext, value: ts.Expression): boolean {
  return isUntyped(t, value) && comesFromJson(t, value);
}

function comesFromJson(t: JsonContext, value: ts.Expression): boolean {
  if (!mayNameJson(t.ctx.program, value)) return false;
  const node = withoutOuterWrappers(value);
  const either = (...parts: ts.Expression[]) =>
    parts.some((part) => comesFromJson(t, part));
  if (ts.isConditionalExpression(node)) {
    return either(node.whenTrue, node.whenFalse);
  }
  if (ts.isBinaryExpression(node)) return either(node.left, node.right);
  if (ts.isAwaitExpression(node) || ts.isElementAccessExpression(node)) {
    return either(node.expression);
  }
  if (ts.isCallExpression(node)) return callGivesJson(t, node);
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return false;
  }
  const name = ts.isIdentifier(node) ? node : node.name;
  const declarations = resolvedDeclarations(t.ctx.checker, name);
  return (
    declarations.some(isJsonMember) ||
    declarations.some((d) => holdsJson(t, d)) ||
    (ts.isPropertyAccessExpression(node) && either(node.expression))
  );
}

/** Whether a variable, field or parameter is given such a value anywhere. */
function holdsJson(t: JsonContext, d: ts.Declaration): boolean {
  if (!isStoredValue(d) || isAmbient(d)) return false;
  return once(t, d, () =>
    storedValues(t, d, (v) => mayNameJson(t.ctx.program, v)).some((value) =>
      comesFromJson(t, value),
    ),
  );
}

function callGivesJson(t: JsonContext, call: ts.CallExpression): boolean {
  const callee = withoutOuterWrappers(call.expression);
  const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
  const declarations = resolvedDeclarations(t.ctx.checker, name);
  if (declarations.some(isJsonMember)) return true;
  if (
    ts.isPropertyAccessExpression(callee) &&
    passesOn(t.ctx, callee.name.text) &&
    comesFromJson(t, callee.expression)
  ) {
    return true;
  }
  return declarations.some((d) => {
    if (isAmbient(d)) return false;
    const fn = functionOf(d);
    return (
      !!fn && once(t, fn, () => returned(fn).some((v) => comesFromJson(t, v)))
    );
  });
}

type Body = ts.FunctionLikeDeclaration;

function functionOf(d: ts.Declaration): Body | null {
  if (ts.isMethodDeclaration(d) || ts.isFunctionDeclaration(d)) return d;
  const value =
    (ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d)) &&
    d.initializer &&
    withoutOuterWrappers(d.initializer);
  return value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))
    ? value
    : null;
}

function returned(fn: Body): ts.Expression[] {
  if (!fn.body) return [];
  if (!ts.isBlock(fn.body)) return [fn.body];
  const values: ts.Expression[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isFunctionLike(n) || ts.isClassLikeDeclaration(n)) return;
    if (ts.isReturnStatement(n) && n.expression) values.push(n.expression);
    n.forEachChild(visit);
  };
  fn.body.forEachChild(visit);
  return values;
}

/**
 * The declarations that hand out parsed JSON, for the cache: the output of
 * another file depends on them (`program-facts.ts`).
 */
export function jsonHolders(t: JsonContext): string[] {
  const files = ts
    .getCodeFiles(t.ctx.program)
    .filter((file) => !file.isDeclarationFile);
  if (!files.some((file) => /\bJSON\b/.test(file.text))) return [];
  const found: string[] = [];
  for (const file of files) {
    const visit = (n: ts.Node): void => {
      if (ts.isFunctionLike(n)) {
        const fn = functionOf(n as ts.Declaration);
        const name = ts.getNameOfDeclaration(n as ts.Declaration);
        if (fn && name && returned(fn).some((v) => comesFromJson(t, v))) {
          found.push(`json ${file.fileName}\0${pathOf(n)}()`);
        }
      }
      if (
        (ts.isPropertyDeclaration(n) ||
          ts.isParameterDeclaration(n) ||
          (ts.isVariableDeclaration(n) && !isLocal(n))) &&
        holdsJson(t, n)
      ) {
        found.push(`json ${file.fileName}\0${pathOf(n)}`);
      }
      n.forEachChild(visit);
    };
    visit(file);
  }
  return found;
}

/** `Hero.load.data`, which stays the same when a line above it changes. */
function pathOf(node: ts.Node): string {
  const names: string[] = [];
  for (let n: ts.Node | undefined = node; n; n = n.parent) {
    const name = ts.getNameOfDeclaration(n as ts.Declaration);
    if (name) names.unshift(name.getText());
  }
  return names.join('.');
}

function isLocal(d: ts.VariableDeclaration): boolean {
  return !!ts.findAncestor(d, ts.isFunctionLike);
}
