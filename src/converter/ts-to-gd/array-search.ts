/**
 * `list.has(n)` for a number. Godot compares strictly in there: an array without
 * an element type finds no `2.0` where `2` is, and no `2` where `2.0` is. One
 * with an element type converts what it is asked for.
 */
import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { isNumberEnum, numberName } from '../common/number-type.ts';
import { effectiveNode } from './effective-parent.ts';
import { isTypedCollection } from './emitted-type.ts';
import { withEmitted } from './operands.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import type { GdExpr } from './precedence.ts';
import { keep } from './prelude.ts';
import { containerType, elementKind, provenKind } from './proven-kind.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { valueKinds } from './value-kind.ts';

/** Methods that look for the value they are given, by what they are called on. */
const SEARCHES: Readonly<Record<string, ReadonlySet<string>>> = {
  array: new Set(['has', 'find', 'rfind', 'count', 'erase']),
  dictionary: new Set(['find_key']),
  unknown: new Set(['has', 'find', 'rfind', 'count', 'erase', 'find_key']),
};

interface Search {
  /** As written, with the wrappers around it. */
  owner: ts.Expression;
  method: string;
  value: ts.Expression;
}

/** A search that may miss a number of the other kind, null for any other call. */
function searchOf(
  t: TransformerDelegate,
  node: ts.CallExpression,
): Search | null {
  const callee = node.expression;
  const [value] = node.arguments;
  if (!value || !ts.isPropertyAccessExpression(callee)) return null;
  const method = callee.name.text;
  if (!SEARCHES['unknown']!.has(method)) return null;
  const { checker } = t.ctx;
  if (!valueKinds(t, checker.getTypeAtLocation(value)).has('number')) {
    return null;
  }
  const list = withoutOuterWrappers(callee.expression);
  const type = checker.getTypeAtLocation(list);
  if (![...valueKinds(t, type)].some((k) => SEARCHES[k]?.has(method))) {
    return null;
  }
  if (isTypedCollection(containerType(t, list))) return null;
  if (provenKind(t, value) === 'int' && holdsInts(t, list)) return null;
  return { owner: callee.expression, method, value };
}

/** Emit such a call with its list in a variable, unless that can be read twice. */
export function withSearchedList(
  t: TransformerDelegate,
  node: ts.CallExpression,
  emit: () => GdExpr | string,
): GdExpr | string {
  const search = searchOf(t, node);
  if (!search || isPath(withoutOuterWrappers(search.owner))) return emit();
  const { owner } = search;
  if (t.emitted.get(owner)?.isKept) return emit();
  const keepList = () => keep(t, owner, t.emitGdExpr(owner).text);
  return withEmitted(t, [{ node: owner, emit: keepList }], emit);
}

/** The argument with the kind it has in the list, null for any other call. */
export function emitSearchedNumber(
  t: TransformerDelegate,
  node: ts.CallExpression,
): string | null {
  const search = searchOf(t, node);
  if (!search) return null;
  const { owner, method, value } = search;
  const name = t.generated.use(t, node, 'number in', '_as_in', (fn) => [
    '# The number as the list has it: an untyped array tells `2` from `2.0`.',
    `static func ${fn}(list, number):`,
    '\tif not list is Array or not (number is int or number is float) or list.has(number):',
    '\t\treturn number',
    '\treturn float(number) if number is int else int(number) if number == int(number) else number',
  ]);
  const list = t.emitExpression(owner);
  const values = method === 'find_key' ? `${list}.values()` : list;
  return `${name}(${values}, ${t.emitExpression(value)})`;
}

/** A name, or a chain of them: reading it twice is free. */
function isPath(node: ts.Expression): boolean {
  return (
    ts.isIdentifier(node) ||
    node.kind === ts.SyntaxKind.ThisKeyword ||
    (ts.isPropertyAccessExpression(node) && isPath(node.expression))
  );
}

// ─── Lists that have only ints ───────────────────────────────

function holdsInts(t: TransformerDelegate, list: ts.Expression): boolean {
  const { checker } = t.ctx;
  const type = checker.getNonNullableType(checker.getTypeAtLocation(list));
  // Whatever goes into something that is declared an `int` is made one.
  const element = checker.getIndexInfoOfType(type, ts.IndexKind.Number);
  if (element && isNumberEnum(element.valueType)) return true;
  if (element && numberName(element.valueType) === 'int') return true;
  if (elementKind(t, list) === 'int') return true;
  // `State.values()` of an enum.
  if (ts.isCallExpression(list)) {
    const callee = list.expression;
    return (
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === 'values' &&
      ts
        .getDeclarations(
          checker.getTypeAtLocation(callee.expression).getSymbol(),
        )
        .some(ts.isEnumDeclaration)
    );
  }
  if (!ts.isIdentifier(list)) return false;
  const [d] = resolvedDeclarations(checker, list);
  return !!d && ts.isVariableDeclaration(d) && staysWhole(t, d);
}

const answers = new WeakMap<
  ts.TypeChecker,
  WeakMap<ts.VariableDeclaration, boolean>
>();

/** `const ids = [1, 2, 3]` that is only read, or given more ints. */
function staysWhole(
  t: TransformerDelegate,
  d: ts.VariableDeclaration,
): boolean {
  let all = answers.get(t.ctx.checker);
  if (!all) answers.set(t.ctx.checker, (all = new WeakMap()));
  const known = all.get(d);
  if (known !== undefined) return known;
  const init = d.initializer && withoutOuterWrappers(d.initializer);
  const isLocal = !!ts.findAncestor(d, ts.isFunctionLike);
  let answer =
    !!init &&
    isLocal &&
    ts.isArrayLiteralExpression(init) &&
    elementKind(t, init) === 'int';
  const visit = (node: ts.Node): void => {
    if (!answer) return;
    if (
      ts.isIdentifier(node) &&
      node.text === d.name.getText() &&
      node !== d.name &&
      resolvedDeclarations(t.ctx.checker, node).includes(d) &&
      !isHarmless(t, node)
    ) {
      answer = false;
    }
    node.forEachChild(visit);
  };
  if (answer) visit(d.getSourceFile());
  all.set(d, answer);
  return answer;
}

/** A use of the list that puts nothing but ints into it. */
function isHarmless(t: TransformerDelegate, use: ts.Identifier): boolean {
  const list = effectiveNode(use);
  const { parent } = list;
  if (ts.isForOfStatement(parent)) return parent.expression === list;
  if (ts.isElementAccessExpression(parent)) {
    const { parent: outer } = effectiveNode(parent);
    return (
      parent.expression === list &&
      !(ts.isBinaryExpression(outer) && outer.left === effectiveNode(parent))
    );
  }
  if (!ts.isPropertyAccessExpression(parent)) return false;
  const call = parent.parent;
  if (!ts.isCallExpression(call) || call.expression !== parent) return false;
  if (!resolvedDeclarations(t.ctx.checker, parent.name).every(isAmbient)) {
    return false;
  }
  return (
    t.ctx.registry?.isConstMethod('Array', parent.name.text) === true ||
    call.arguments.every((a) => provenKind(t, a) === 'int')
  );
}
