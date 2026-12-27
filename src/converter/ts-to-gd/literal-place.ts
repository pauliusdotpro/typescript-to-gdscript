/**
 * The written type of an array or object literal, from the place it goes into or
 * the value beside it, and of what stands inside of one.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient } from '../common/gd-names.ts';
import {
  dictionaryArguments,
  elementOf,
  memberOf,
  parametersOf,
  written,
  type Written,
} from './declared-type.ts';
import { effectiveNode, isPassedOn } from './effective-parent.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  effectiveKey,
  entryOf,
  placeType,
  typeOfCall,
  typeOfExpression,
} from './value-type.ts';

export function elementPlace(
  t: TransformerDelegate,
  array: ts.ArrayLiteralExpression,
  value: ts.Expression,
): Written | null {
  const index = ts.indexInList(array.elements, value);
  const pair = pairOfDict(t, array);
  if (pair) {
    const type = dictionaryPlace(t, pair);
    const args = type && dictionaryArguments(t, type);
    return args ? args[index as 0 | 1] : null;
  }
  const type = placeType(t, array);
  return type ? elementOf(t, type, index) : callbackElement(t, array);
}

/** The `gd.dict([...])` that `array` is a `[key, value]` pair of. */
function pairOfDict(
  t: TransformerDelegate,
  array: ts.ArrayLiteralExpression,
): ts.CallExpression | null {
  const list = array.parent;
  const call = list.parent;
  return ts.isArrayLiteralExpression(list) &&
    ts.isCallExpression(call) &&
    call.arguments[0] === list &&
    t.isGdHelperCall(call, 'dict')
    ? call
    : null;
}

const isDefault = ({ operatorToken }: ts.BinaryExpression): boolean =>
  operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
  operatorToken.kind === ts.SyntaxKind.BarBarToken;

/**
 * The type of the other value in `list ?? []` or `ok ? list : [1]`, for a literal
 * that goes into something without a type. Null when it isn't of that type.
 */
export function siblingType(
  t: TransformerDelegate,
  literal: ts.Expression,
): Written | null {
  const { checker } = t.ctx;
  let node = effectiveNode(literal) as ts.Expression;
  while (isPassedOn(node.parent, node)) {
    const { parent } = node;
    const other = ts.isConditionalExpression(parent)
      ? parent.whenTrue === node
        ? parent.whenFalse
        : parent.whenTrue
      : isDefault(parent as ts.BinaryExpression)
        ? (parent as ts.BinaryExpression).left
        : node;
    const type = other === node ? null : typeOfExpression(t, other);
    if (type) {
      const wanted = checker.getNonNullableType(
        checker.getTypeAtLocation(other),
      );
      const own = checker.getTypeAtLocation(literal);
      return checker.isTypeAssignableTo(own, wanted) ? type : null;
    }
    node = effectiveNode(parent) as ts.Expression;
  }
  return null;
}

/** `gd.dict<K, V>(…)` says its type itself. */
export function dictionaryPlace(
  t: TransformerDelegate,
  node: ts.Expression,
): Written | null {
  return (
    placeType(t, node) ??
    (ts.isCallExpression(node) && node.typeArguments?.length === 2
      ? typeOfCall(t, node)
      : null)
  );
}

/** `[a, b].map(this.take)`: the elements go to the parameter of `take`. */
function callbackElement(
  t: TransformerDelegate,
  array: ts.ArrayLiteralExpression,
): Written | null {
  const access = effectiveNode(array).parent;
  if (!access || !ts.isPropertyAccessExpression(access)) return null;
  const call = access.parent;
  const callback = ts.isCallExpression(call) ? call.arguments[0] : undefined;
  if (!callback) return null;
  const signature = ts.getCallSignatures(
    t.ctx.checker.getTypeAtLocation(callback),
  )[0];
  const declaration = ts.getSignatureDeclaration(signature);
  const param = declaration && parametersOf(declaration)[0];
  return param && param.type && !isAmbient(param) ? written(param.type) : null;
}

export function propertyPlace(
  t: TransformerDelegate,
  literal: ts.Node,
  name: ts.PropertyName,
): Written | null {
  if (!ts.isObjectLiteralExpression(literal)) return null;
  const getset = getsetProperty(t, literal);
  if (getset) {
    const type =
      (literal.parent as ts.CallExpression).typeArguments?.[0] ?? getset.type;
    return type && name.getText() === 'value' ? written(type) : null;
  }
  const type = placeType(t, literal);
  if (!type) return null;
  if (ts.isComputedPropertyName(name)) {
    return entryOf(t, type, effectiveKey(name.expression));
  }
  return memberOf(t, type, name.text);
}

/** The property a `gd.getset({...})` literal belongs to. */
export function getsetProperty(
  t: TransformerDelegate,
  literal: ts.Node | undefined,
): ts.PropertyDeclaration | null {
  const call = literal?.parent;
  return call &&
    ts.isCallExpression(call) &&
    t.isGdHelperCall(call, 'getset') &&
    ts.isPropertyDeclaration(call.parent)
    ? call.parent
    : null;
}
