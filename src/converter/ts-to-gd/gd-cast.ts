import * as ts from '../../typescript/index.ts';
import { isAnonymousClassName } from '../common/index.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { Prec, receiver, typeOperator, type GdExpr } from './precedence.ts';

/** A `gd.orNull(...)` call, the one predicate for it. */
export function isOrNullCall(node: ts.Expression): node is ts.CallExpression {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === 'gd' &&
    callee.name.text === 'orNull'
  );
}

/**
 * `gd.orNull(value)` -> `value`. It only tells TypeScript what GDScript
 * already has: every `undefined` the dialect can produce is `null` in the
 * `.gd`. Returns null if this is not a gd.orNull call.
 */
export function tryEmitGdOrNull(
  t: TransformerDelegate,
  node: ts.CallExpression,
  obj: ts.Expression,
  method: string,
): GdExpr | string | null {
  if (!ts.isIdentifier(obj) || obj.text !== 'gd' || method !== 'orNull') {
    return null;
  }
  if (node.arguments.length !== 1) {
    t.addDiagnostic(node, 'error', 'gd.orNull() takes exactly one argument');
    return 'null';
  }
  return t.emitGdExpr(node.arguments[0]!);
}

/**
 * An operand of an operator a helper builds. It is a call argument in
 * TypeScript, so the source shows no grouping: anything but a plain chain is
 * parenthesized, whether or not GDScript needs it.
 */
export function emitOperand(
  t: TransformerDelegate,
  node: ts.Expression,
): string {
  return receiver(t.emitGdExpr(node));
}

/**
 * The type on the right of `is` and `as`. GDScript takes only a name there,
 * not `self.Inner`. A class of an anonymous script goes by its bare name, which
 * an inner class finds in the script around it, too.
 */
export function emitTypeOperand(
  t: TransformerDelegate,
  node: ts.Expression,
): string {
  const names: string[] = [];
  let root = withoutOuterWrappers(node);
  while (ts.isPropertyAccessExpression(root)) {
    names.unshift(root.name.text);
    root = root.expression;
  }
  return names.length > 0 &&
    ts.isIdentifier(root) &&
    root.text === t.currentClassName &&
    isAnonymousClassName(root.text)
    ? names.join('.')
    : t.emitExpression(node);
}

/**
 * Handle `gd.as(value, Type)` -> `value as Type`.
 * Returns null if this is not a gd.as call.
 */
export function tryEmitGdAs(
  t: TransformerDelegate,
  node: ts.CallExpression,
  obj: ts.Expression,
  method: string,
): GdExpr | null {
  if (!ts.isIdentifier(obj) || obj.text !== 'gd' || method !== 'as')
    return null;
  if (node.arguments.length < 2) return null;
  const type = emitTypeOperand(t, node.arguments[1]!);
  return typeOperator(Prec.Cast, 'as', t.emitGdExpr(node.arguments[0]!), type);
}

/**
 * Handle `gd.is(value, Type)` -> `value is Type`.
 * Returns null if this is not a gd.is call.
 */
export function tryEmitGdIs(
  t: TransformerDelegate,
  node: ts.CallExpression,
  obj: ts.Expression,
  method: string,
): GdExpr | null {
  if (!ts.isIdentifier(obj) || obj.text !== 'gd' || method !== 'is')
    return null;
  if (node.arguments.length < 2) return null;
  const type = emitTypeOperand(t, node.arguments[1]!);
  return typeOperator(
    Prec.TypeTest,
    'is',
    t.emitGdExpr(node.arguments[0]!),
    type,
  );
}
