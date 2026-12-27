/**
 * `line.points.append(v)`: a getter of the engine hands out a packed array, and
 * most arrays and dictionaries, as a copy, so that the change would be lost.
 * It goes to a variable, and that is written back:
 *
 *     var _points = line.points
 *     _points.append(v)
 *     line.points = _points
 *
 * Which properties hand out their own array isn't in Godot's docs. Writing
 * back one of those changes nothing.
 */
import * as ts from '../../typescript/index.ts';
import { emitAssignment } from './assignment.ts';
import { effectiveNode } from './effective-parent.ts';
import { effectsOf } from './effects.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { isStep } from './place-names.ts';
import { isRepeatable } from './places.ts';
import { receiver, type GdExpr } from './precedence.ts';
import { keep, precede } from './prelude.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  builtInOf,
  isCopied,
  isEngineProperty,
  isPackedArray,
  methodCall,
} from './traps/values.ts';
import { declarationsOf } from './value-type.ts';

/**
 * The object and the key of a `get` whose value is written to, which goes out as
 * an element: `d.get('a')!.x = 5` as `d["a"].x = 5`. Of a `Vector2`, the method
 * hands out a copy.
 */
export function writtenElement(
  t: TransformerDelegate,
  node: ts.Expression,
): { owner: ts.Expression; key: ts.Expression } | null {
  const made = methodCall(node);
  if (made?.method !== 'get' || made.args.length !== 1) return null;
  let at = effectiveNode(node);
  while (
    (ts.isPropertyAccessExpression(at.parent) ||
      ts.isElementAccessExpression(at.parent)) &&
    at.parent.expression === at
  ) {
    at = effectiveNode(at.parent);
  }
  const target = targetOf(at.parent);
  if (at === effectiveNode(node) || !target || effectiveNode(target) !== at) {
    return null;
  }
  if (!isCopied(t, node)) return null;
  const type = builtInOf(t, made.owner);
  return type === 'Dictionary' || type === 'Array'
    ? { owner: made.owner, key: made.args[0]! }
    : null;
}

/** The array or dictionary of the engine that `node` changes in place. */
export function changedEngineList(
  t: TransformerDelegate,
  node: ts.Node,
): ts.PropertyAccessExpression | null {
  const made = methodCall(node);
  if (made) {
    if (!ts.isPropertyAccessExpression(made.base)) return null;
    const type = listTypeOf(t, made.base);
    return type &&
      t.ctx.registry?.isConstMethod(type, made.method) === false &&
      isEngineProperty(t, made.base)
      ? made.base
      : null;
  }
  let at = targetOf(node);
  while (
    at &&
    (ts.isPropertyAccessExpression(at) || ts.isElementAccessExpression(at))
  ) {
    const owner = withoutOuterWrappers(at.expression);
    if (ts.isElementAccessExpression(at)) {
      if (isEngineProperty(t, owner) && listTypeOf(t, owner)) return owner;
    }
    if (!isCopied(t, owner)) return null;
    at = owner;
  }
  return null;
}

function targetOf(node: ts.Node): ts.Expression | null {
  if (ts.isBinaryExpression(node)) {
    return isAssignmentOperator(node.operatorToken.kind)
      ? withoutOuterWrappers(node.left)
      : null;
  }
  return isStep(node) ? withoutOuterWrappers(node.operand) : null;
}

function listTypeOf(
  t: TransformerDelegate,
  node: ts.Expression,
): string | null {
  const type = builtInOf(t, node);
  return type === 'Array' || type === 'Dictionary' || isPackedArray(type)
    ? type
    : null;
}

/** Whether the change is a statement of its own, so that others can go around it. */
export const isWrittenBack = (
  t: TransformerDelegate,
  node: ts.Node,
  list: ts.PropertyAccessExpression,
): boolean =>
  ts.isExpressionStatement(effectiveNode(node).parent) && isWritable(t, list);

function isWritable(
  t: TransformerDelegate,
  list: ts.PropertyAccessExpression,
): boolean {
  const declarations = declarationsOf(t, list);
  return !declarations.some(
    (d) =>
      (ts.isGetAccessorDeclaration(d) &&
        !declarations.some(ts.isSetAccessorDeclaration)) ||
      !!(ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Readonly),
  );
}

/** What TypeScript evaluates between the list and its change. */
function operandsAfter(
  node: ts.Expression,
  list: ts.Expression,
): ts.Expression[] {
  if (ts.isCallExpression(node)) return [...node.arguments];
  const operands: ts.Expression[] = [];
  let at = targetOf(node);
  while (at && at !== list) {
    if (ts.isElementAccessExpression(at)) {
      operands.unshift(at.argumentExpression);
    } else if (!ts.isPropertyAccessExpression(at)) break;
    at = withoutOuterWrappers(at.expression);
  }
  return ts.isBinaryExpression(node) ? [...operands, node.right] : operands;
}

/** Emit a statement that changes such a list. False for any other. */
export function emitEngineListChange(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  const list = changedEngineList(t, node);
  if (!list || !isWrittenBack(t, node, list)) return false;
  const object = list.expression;
  const done: ts.Node[] = [list];
  const keepNow = (operand: ts.Expression): GdExpr => {
    const kept = keep(t, operand, t.emitExpression(operand));
    t.emitted.set(operand, kept);
    done.push(operand);
    return kept;
  };
  const owner = isRepeatable(t, object)
    ? t.emitGdExpr(object)
    : keepNow(object);
  // In TypeScript the array is the object's own, so what these do to it stays.
  for (const operand of operandsAfter(node, list)) {
    if (effectsOf(t, operand).writes.size > 0) keepNow(operand);
  }
  try {
    const place = `${receiver(owner)}.${list.name.text}`;
    const copy = keep(t, list, place);
    t.emitted.set(list, copy);
    if (ts.isCallExpression(node)) precede(t, node, t.emitExpression(node));
    else emitAssignment(t, node as ts.BinaryExpression, false);
    precede(t, node, `${place} = ${copy.text}`);
  } finally {
    for (const operand of done) t.emitted.delete(operand);
  }
  return true;
}
