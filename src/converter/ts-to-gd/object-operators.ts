/** `typeof` and `delete`, and the shift that takes a number for 32 bits. */
import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { emitDictionaryKey, isDictionaryType } from './dictionary-keys.ts';
import { typeConstant } from './fresh-names.ts';
import { isCertainlyInt } from './called-kind.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import {
  atom,
  infix,
  Prec,
  prefix,
  receiver,
  type GdExpr,
} from './precedence.ts';
import { emitOrdered, precede } from './prelude.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { emitTwice } from './value-operators.ts';

/**
 * `>>>`: 32 bits, unsigned, as in JavaScript. GDScript has no bits of a float,
 * so what is not certainly an int is made one.
 */
export function unsignedShift(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
  value: GdExpr,
  count: GdExpr,
): GdExpr {
  const whole = (side: ts.Expression, { text }: GdExpr) =>
    isCertainlyInt(t, side) ? null : atom(`int(${text})`);
  const left = whole(node.left, value) ?? value;
  const bits = /^\d+$/.test(count.text)
    ? atom(String(Number(count.text) & 31))
    : infix('&', whole(node.right, count) ?? count, atom('31'));
  return infix('>>', infix('&', left, atom('0xFFFFFFFF')), bits);
}

const TYPEOF_TESTS: ReadonlyMap<string, readonly string[]> = new Map([
  ['number', ['TYPE_INT', 'TYPE_FLOAT']],
  ['string', ['TYPE_STRING', 'TYPE_STRING_NAME']],
  ['boolean', ['TYPE_BOOL']],
  ['function', ['TYPE_CALLABLE']],
]);

function hasType(
  t: TransformerDelegate,
  node: ts.Node,
  value: GdExpr,
  types: readonly string[],
): GdExpr {
  return types
    .map((type) =>
      infix(
        '==',
        atom(`typeof(${value.text})`),
        atom(typeConstant(t, node, type)),
      ),
    )
    .reduce((a, b) => infix('or', a, b));
}

/** Whether a value can be `null`, and not only `undefined`. */
function canBeNull(t: TransformerDelegate, node: ts.Expression): boolean {
  const type = t.ctx.checker.getTypeAtLocation(node);
  const flags = ts.TypeFlags.Null | ts.TypeFlags.Any | ts.TypeFlags.Unknown;
  return (type.isUnionType() ? type.getTypes() : [type]).some(
    (m) => !!(m.flags & flags),
  );
}

/** A class itself, which is a function in JavaScript. `JSON` is an object there. */
function isClass(t: TransformerDelegate, node: ts.Expression): boolean {
  if (isJson(t, node)) return false;
  const type = t.ctx.checker.getTypeAtLocation(node);
  return ts.getConstructSignatures(type).length > 0;
}

function isJson(t: TransformerDelegate, expr: ts.Expression): boolean {
  const node = withoutOuterWrappers(expr);
  return (
    ts.isIdentifier(node) &&
    node.text === 'JSON' &&
    resolvedDeclarations(t.ctx.checker, node).every(isAmbient)
  );
}

export function emitTypeofValue(
  t: TransformerDelegate,
  node: ts.TypeOfExpression,
): GdExpr {
  if (isClass(t, node.expression)) return atom('"function"');
  if (isJson(t, node.expression)) return atom('"object"');
  const value = emitTwice(t, node.expression);
  let text = canBeNull(t, node.expression)
    ? '"object"'
    : `"object" if ${value.text} != null else "undefined"`;
  for (const [name, types] of TYPEOF_TESTS) {
    text = `"${name}" if ${hasType(t, node, value, types).text} else ${text}`;
  }
  return atom(`(${text})`);
}

/** `typeof x === 'number'`, or null for any other comparison. */
export function tryEmitTypeofTest(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): GdExpr | null {
  const { kind } = node.operatorToken;
  const isEqual =
    kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
    kind === ts.SyntaxKind.EqualsEqualsToken;
  if (
    !isEqual &&
    kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken &&
    kind !== ts.SyntaxKind.ExclamationEqualsToken
  ) {
    return null;
  }
  const sides = [node.left, node.right].map(withoutOuterWrappers);
  const operand = sides.find(ts.isTypeOfExpression)?.expression;
  const name = sides.find(ts.isStringLiteralLikeNode)?.text;
  if (!operand || name === undefined) return null;
  // `emitTypeofValue` knows it.
  if (isClass(t, operand) || isJson(t, operand)) return null;
  const is = (test: GdExpr) =>
    isEqual ? test : prefix(Prec.Not, 'not ', test);
  if (name === 'undefined') {
    return infix(isEqual ? '==' : '!=', t.emitGdExpr(operand), atom('null'));
  }
  if (name === 'object') {
    const others = [...TYPEOF_TESTS.values()].flat();
    if (!canBeNull(t, operand)) others.unshift('TYPE_NIL');
    const type = atom(`typeof(${t.emitExpression(operand)})`);
    const isOther = infix(
      'in',
      type,
      atom(`[${others.map((o) => typeConstant(t, node, o)).join(', ')}]`),
    );
    return isEqual ? prefix(Prec.Not, 'not ', isOther) : isOther;
  }
  const types = TYPEOF_TESTS.get(name);
  if (!types) {
    t.addDiagnostic(
      node,
      'error',
      `No value has the \`typeof\` '${name}' in GDScript`,
    );
    return atom('null');
  }
  const value =
    types.length > 1 ? emitTwice(t, operand) : t.emitGdExpr(operand);
  return is(hasType(t, node, value, types));
}

const DELETE_ERROR =
  '`delete` only takes a key out of a dictionary: an object of a class keeps ' +
  'its fields in Godot, and an array its length. Assign `null`, or use ' +
  '`list.remove_at(i)`.';

export function emitDelete(
  t: TransformerDelegate,
  node: ts.DeleteExpression,
): void {
  const target = withoutOuterWrappers(node.expression);
  const isMember =
    ts.isPropertyAccessExpression(target) ||
    ts.isElementAccessExpression(target);
  const type = isMember
    ? t.ctx.checker.getTypeAtLocation(target.expression)
    : undefined;
  if (!isMember || !type || !isDictionaryType(t, type)) {
    t.addDiagnostic(node, 'error', DELETE_ERROR);
    return;
  }
  if (ts.isPropertyAccessExpression(target)) {
    const base = receiver(t.emitGdExpr(target.expression));
    const key = t.escapeGdString(target.name.text);
    precede(t, node, `${base}.erase("${key}")`);
    return;
  }
  const index = target.argumentExpression;
  const [base, key] = emitOrdered(t, [
    { node: target.expression, runsLast: true },
    { node: index, emit: () => emitDictionaryKey(t, index, type) },
  ]);
  precede(t, node, `${receiver(base!)}.erase(${key!.text})`);
}
