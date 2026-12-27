/**
 * `===` and `!==`.
 *
 * Godot's `==` is the same for almost everything. It differs in two ways.
 *
 * It compares arrays and dictionaries by content. Someone who writes `a === b`
 * for two of them may mean either, so that is reported.
 *
 * And it stops at two values of different types (`"auto" == 3`), in a release
 * build without a word and with a wrong result. Where the types say that this
 * can happen, the comparison goes through `is_same`, which looks at the type
 * first. That tells `1` from `1.0`, so a number that can meet another type
 * takes a function of its own.
 */

import * as ts from '../../typescript/index.ts';
import { atom, infix, Prec, prefix, type GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  isCollection,
  valueKinds,
  type TypeSource,
  type ValueKind,
} from './value-kind.ts';

type Comparison = '==' | 'is_same' | 'function' | 'content';

const CONTENT_ERROR =
  'TypeScript asks here whether both are the very same array or dictionary, ' +
  'and Godot would compare what is in them. Write `is_same(a, b)` for the ' +
  'first, `gd.ops.eq(a, b)` for the second.';

const LOOSE_WARNING =
  "`==` converts one type into the other in JavaScript, so `5 == '5'` holds. " +
  'Godot converts nothing here. Write `===`.';

export function isEquality(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
    kind === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
    kind === ts.SyntaxKind.EqualsEqualsToken ||
    kind === ts.SyntaxKind.ExclamationEqualsToken
  );
}

/** The kinds of both sides, without `null`: anything compares with that. */
function kindsOf(
  t: TypeSource,
  left: ts.Expression,
  right: ts.Expression,
): [ValueKind[], ValueKind[]] {
  return [left, right].map((e) => {
    const kinds = valueKinds(t, t.ctx.checker.getTypeAtLocation(e));
    kinds.delete('null');
    kinds.delete('undefined');
    return [...kinds];
  }) as [ValueKind[], ValueKind[]];
}

/** True where a comparison in Godot looks into an array or a dictionary. */
export function comparesContent(
  t: TypeSource,
  node: ts.BinaryExpression,
): boolean {
  const [a, b] = kindsOf(t, node.left, node.right);
  return mayMeet(a, b, isCollection);
}

/** The same where it may do so, as nothing tells what the values are. */
export function mayCompareContent(
  t: TypeSource,
  node: ts.BinaryExpression,
): boolean {
  const [a, b] = kindsOf(t, node.left, node.right);
  return (
    mayMeet(a, b, isCollection) ||
    (a.includes('unknown') && b.includes('unknown'))
  );
}

function comparisonOf(
  t: TransformerDelegate,
  left: ts.Expression,
  right: ts.Expression,
  isGuarded: boolean,
): Comparison {
  const [a, b] = kindsOf(t, left, right);
  if (a.length === 0 || b.length === 0) return '==';
  if (mayMeet(a, b, isCollection)) return isGuarded ? 'is_same' : 'content';
  if (a.includes('reference') || b.includes('reference')) return 'is_same';
  const all = [...a, ...b];
  // Nothing tells what an `any` holds.
  if (!all.includes('unknown')) {
    if (all.every((kind) => kind === all[0])) return '==';
    if (all.every((k) => k === 'string' || k === 'name')) return '==';
  }
  // The ones `is_same` tells apart although `===` doesn't.
  const isLoose = (k: ValueKind) => k === 'number' || k === 'name';
  const isText = (k: ValueKind) => k === 'string' || k === 'unknown';
  return all.includes('name') ||
    mayMeet(a, b, isLoose) ||
    (all.includes('unknown') && a.some(isText) && b.some(isText))
    ? 'function'
    : 'is_same';
}

/** Whether both sides can hold a value of such a kind at the same time. */
function mayMeet(
  a: readonly ValueKind[],
  b: readonly ValueKind[],
  isIt: (kind: ValueKind) => boolean,
): boolean {
  return (
    a.some((k) => isIt(k) && (b.includes(k) || b.includes('unknown'))) ||
    b.some((k) => isIt(k) && a.includes('unknown'))
  );
}

/**
 * `left === right`, or its opposite, of operands that are emitted already. A
 * `match` never stops at two types, so `isGuarded` takes the place of one.
 */
export function emitEquality(
  t: TransformerDelegate,
  left: { node: ts.Expression; gd: GdExpr },
  right: { node: ts.Expression; gd: GdExpr },
  { isNegated = false, isGuarded = false, isLoose = false } = {},
): GdExpr {
  let how = comparisonOf(t, left.node, right.node, isGuarded);
  if (isLoose && (how === 'is_same' || how === 'function')) {
    const [a, b] = kindsOf(t, left.node, right.node);
    // Godot says so itself, while the game runs in the editor.
    if (a.includes('unknown') || b.includes('unknown')) how = '==';
    else if (mayConvert(a, b)) {
      t.addDiagnostic(left.node.parent, 'warning', LOOSE_WARNING);
    }
  }
  if (how === 'content') {
    t.addDiagnostic(left.node.parent, 'type-error', CONTENT_ERROR);
  }
  if (how === '==' || how === 'content')
    return infix(isNegated ? '!=' : '==', left.gd, right.gd);
  const name = how === 'is_same' ? how : equalFunction(t, left.node);
  const call = atom(`${name}(${left.gd.text}, ${right.gd.text})`);
  return isNegated ? prefix(Prec.Not, 'not ', call) : call;
}

/** `5 == '5'` and `1 == true` hold in JavaScript. */
function mayConvert(a: readonly ValueKind[], b: readonly ValueKind[]): boolean {
  const isPrimitive = (k: ValueKind) => /^(number|string|name|bool)$/.test(k);
  return a.some(
    (x) => isPrimitive(x) && b.some((y) => isPrimitive(y) && x !== y),
  );
}

/** Tells apart what `===` does, and takes every value. */
function equalFunction(t: TransformerDelegate, node: ts.Node): string {
  return t.generated.use(t, node, 'equal', '_equal', (name) => [
    '# `===` for values of any type. `==` stops the function at two different ones.',
    `static func ${name}(a, b) -> bool:`,
    '\tif a == null or b == null:',
    '\t\treturn a == b',
    '\tif (a is int or a is float) and (b is int or b is float):',
    '\t\treturn a == b',
    '\tif (a is String or a is StringName) and (b is String or b is StringName):',
    '\t\treturn a == b',
    '\treturn is_same(a, b)',
  ]);
}
