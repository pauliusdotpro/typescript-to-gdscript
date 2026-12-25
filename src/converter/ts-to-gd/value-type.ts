/**
 * The written type of an expression, and of the place an expression goes into:
 * a declaration, an assignment, an argument, a property of a literal.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import {
  callArguments,
  dictionaryArguments,
  elementOf,
  functionOf,
  matchParameters,
  memberOf,
  parametersOf,
  parameterType,
  valueOf,
  written,
  type Written,
} from './declared-type.ts';
import { takesDictionaryKey } from './dictionary-keys.ts';
import { effectiveNode } from './effective-parent.ts';
import { isOrNullCall } from './gd-cast.ts';
import type { TransformerDelegate } from './transformer-types.ts';

const visiting = new Set<ts.Node>();

/** Answer `null` for a declaration that is defined by itself. */
function guarded<T>(node: ts.Node, find: () => T | null): T | null {
  if (visiting.has(node)) return null;
  visiting.add(node);
  try {
    return find();
  } finally {
    visiting.delete(node);
  }
}

/** A name in an expression: the identifier itself, or the one behind the dot. */
export function declarationsOf(
  t: TransformerDelegate,
  node: ts.Expression,
): readonly ts.Declaration[] {
  return resolvedDeclarations(
    t.ctx.checker,
    ts.isPropertyAccessExpression(node) ? node.name : node,
  );
}

/** `as const`, `as any` and `as unknown` say nothing about the value. */
function castType(node: ts.Node): ts.TypeNode | null {
  if (
    !ts.isAsExpression(node) &&
    !ts.isSatisfiesExpression(node) &&
    !ts.isTypeAssertion(node)
  ) {
    return null;
  }
  const { type } = node;
  return type.kind === ts.SyntaxKind.AnyKeyword ||
    type.kind === ts.SyntaxKind.UnknownKeyword ||
    ts.isConstTypeReference(type)
    ? null
    : type;
}

/** The written type of the value of `expr`, null when nothing says it. */
export function typeOfExpression(
  t: TransformerDelegate,
  expr: ts.Expression,
): Written | null {
  if (ts.isParenthesizedExpression(expr) || ts.isNonNullExpression(expr)) {
    return typeOfExpression(t, expr.expression);
  }
  const cast = castType(expr);
  if (cast) return written(cast);
  if (ts.isAwaitExpression(expr)) return typeOfExpression(t, expr.expression);
  if (ts.isIdentifier(expr)) return typeOfDeclared(t, declarationsOf(t, expr));
  if (ts.isPropertyAccessExpression(expr)) {
    const owner = typeOfExpression(t, expr.expression);
    return (
      (owner && memberOf(t, owner, expr.name.text)) ??
      typeOfDeclared(t, declarationsOf(t, expr))
    );
  }
  if (ts.isElementAccessExpression(expr)) {
    const owner = typeOfExpression(t, expr.expression);
    const key = effectiveKey(expr.argumentExpression);
    if (owner) return entryOf(t, owner, key);
    return ts.isStringLiteralLikeNode(key)
      ? typeOfDeclared(t, resolvedDeclarations(t.ctx.checker, key))
      : null;
  }
  if (ts.isCallExpression(expr)) return typeOfCall(t, expr);
  if (ts.isConditionalExpression(expr)) {
    return (
      typeOfExpression(t, expr.whenTrue) ?? typeOfExpression(t, expr.whenFalse)
    );
  }
  return null;
}

function effectiveKey(key: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(key) || ts.isNonNullExpression(key)) {
    key = key.expression;
  }
  return key;
}

/** What stands under `key` in an array, a dictionary or an object. */
function entryOf(
  t: TransformerDelegate,
  owner: Written,
  key: ts.Expression,
): Written | null {
  if (ts.isStringLiteralLikeNode(key)) return memberOf(t, owner, key.text);
  const index = ts.isNumericLiteral(key) ? Number(key.text) : undefined;
  return elementOf(t, owner, index) ?? valueOf(t, owner);
}

function typeOfCall(
  t: TransformerDelegate,
  call: ts.CallExpression,
): Written | null {
  const isOrNull: boolean = isOrNullCall(call);
  if (isOrNull) return typeOfExpression(t, call.arguments[0]!);
  if (takesDictionaryKey(t, call)) {
    const owner = typeOfExpression(t, call.expression.expression);
    const isRead = /^get(_or_add)?$/.test(call.expression.name.text);
    return owner && isRead ? entryOf(t, owner, call.arguments[0]!) : null;
  }
  const declaration = ts.getSignatureDeclaration(
    t.ctx.checker.getResolvedSignature(call),
  );
  if (!declaration || ts.isJSDocSignature(declaration) || !declaration.type) {
    return null;
  }
  // `max(): float` gives back the int it was given.
  if (
    ts.isIdentifier(call.expression) &&
    isAmbient(declaration) &&
    t.ctx.registry?.returnsVariant(call.expression.text)
  ) {
    return null;
  }
  const args = callArguments(t, call, declaration, (e) =>
    typeOfExpression(t, e),
  );
  return { node: declaration.type, args };
}

function typeOfDeclared(
  t: TransformerDelegate,
  [d]: readonly ts.Declaration[],
): Written | null {
  return d ? guarded(d, () => typeOfDeclaration(t, d)) : null;
}

function typeOfDeclaration(
  t: TransformerDelegate,
  d: ts.Declaration,
): Written | null {
  if (ts.isShorthandPropertyAssignment(d)) {
    return typeOfExpression(t, d.name as ts.Identifier);
  }
  if (ts.isPropertyAssignment(d)) {
    const place = placeType(t, d.initializer);
    return place ?? typeOfExpression(t, d.initializer);
  }
  if (ts.isGetAccessorDeclaration(d)) return d.type ? written(d.type) : null;
  if (ts.isPropertySignatureDeclaration(d))
    return d.type ? written(d.type) : null;
  if (ts.isSetAccessorDeclaration(d)) {
    return d.parameters[0]?.type ? written(d.parameters[0].type) : null;
  }
  if (
    !ts.isVariableDeclaration(d) &&
    !ts.isPropertyDeclaration(d) &&
    !ts.isParameterDeclaration(d)
  ) {
    return null;
  }
  if (d.type) return written(d.type);
  if (d.initializer) return typeOfExpression(t, d.initializer);
  if (ts.isParameterDeclaration(d)) return typeOfLambdaParameter(t, d);
  const list = d.parent;
  if (ts.isVariableDeclarationList(list) && ts.isForOfStatement(list.parent)) {
    const iterable = typeOfExpression(t, list.parent.expression);
    return iterable && elementOf(t, iterable);
  }
  return null;
}

/** A lambda's parameter has the type its caller passes. */
function typeOfLambdaParameter(
  t: TransformerDelegate,
  param: ts.ParameterDeclaration,
): Written | null {
  const lambda = param.parent;
  if (!ts.isArrowFunction(lambda) && !ts.isFunctionExpression(lambda)) {
    return null;
  }
  const type = placeType(t, lambda);
  const fn = type && functionOf(t, type);
  if (!fn) return null;
  const index = parametersOf(lambda).indexOf(param);
  return parameterType(t, parametersOf(fn.node), fn.args, index);
}

// ─── Places ──────────────────────────────────────────────────

/** Where a value goes, through the wrappers and conditionals around it. */
export interface Destination {
  /** The value as `parent` holds it. */
  value: ts.Expression;
  parent: ts.Node;
  inConditional: boolean;
  /** The innermost type the value is cast to on the way. */
  cast: ts.TypeNode | null;
}

export function destinationOf(node: ts.Expression): Destination | null {
  let value = node;
  let inConditional = false;
  let cast: ts.TypeNode | null = null;
  for (;;) {
    const outer = effectiveNode(value) as ts.Expression;
    for (let n: ts.Node = value; n !== outer && !cast; n = n.parent) {
      cast = castType(n.parent);
    }
    const { parent } = outer;
    if (!parent) return null;
    if (!ts.isConditionalExpression(parent) || parent.condition === outer) {
      return { value: outer, parent, inConditional, cast };
    }
    value = parent;
    inConditional = true;
  }
}

/**
 * The written type of the place `node` goes into, null when there is none. A
 * literal that is cast to a type is meant to be one: `{ v: 1 } as Wave`.
 */
export function placeType(
  t: TransformerDelegate,
  node: ts.Expression,
): Written | null {
  const to = destinationOf(node);
  if (!to) return null;
  return typeOfPlace(t, to) ?? (to.cast && written(to.cast));
}

/** The same without a cast, which is erased: `n as float` stays an int. */
export function declaredPlace(
  t: TransformerDelegate,
  node: ts.Expression,
): Written | null {
  const to = destinationOf(node);
  return to && typeOfPlace(t, to);
}

function typeOfPlace(
  t: TransformerDelegate,
  { value, parent }: Destination,
): Written | null {
  if (
    (ts.isVariableDeclaration(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isParameterDeclaration(parent)) &&
    parent.initializer === value
  ) {
    return parent.type ? written(parent.type) : null;
  }
  if (ts.isReturnStatement(parent)) {
    const fn = ts.findAncestor(parent, ts.isFunctionLike);
    return fn ? returnType(t, fn) : null;
  }
  if (ts.isArrowFunction(parent)) return returnType(t, parent);
  if (
    ts.isBinaryExpression(parent) &&
    parent.right === value &&
    parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
  ) {
    return typeOfExpression(t, parent.left);
  }
  if (
    (ts.isCallExpression(parent) || ts.isNewExpression(parent)) &&
    parent.expression !== value
  ) {
    return argumentType(t, parent, value);
  }
  if (ts.isArrayLiteralExpression(parent))
    return elementPlace(t, parent, value);
  if (ts.isPropertyAssignment(parent) && parent.initializer === value) {
    return propertyPlace(t, parent.parent, parent.name);
  }
  if (ts.isShorthandPropertyAssignment(parent)) {
    return propertyPlace(t, parent.parent, parent.name);
  }
  return null;
}

/** What a function returns: as written, or as its place wants it. */
function returnType(
  t: TransformerDelegate,
  fn: ts.SignatureDeclaration | ts.JSDocSignature,
): Written | null {
  if (ts.isJSDocSignature(fn)) return null;
  if (fn.type) return written(fn.type);
  if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) return null;
  return guarded(fn, () => {
    const type = placeType(t, fn);
    const wanted = type && functionOf(t, type);
    return wanted && { node: wanted.node.type, args: wanted.args };
  });
}

/** The declaration a call runs, the implementation of an overloaded one. */
export function calledDeclaration(
  t: TransformerDelegate,
  node: ts.CallExpression | ts.NewExpression,
): ts.SignatureDeclaration | undefined {
  const declared = ts.getSignatureDeclaration(
    t.ctx.checker.getResolvedSignature(node),
  );
  if (!declared || ts.isJSDocSignature(declared)) return undefined;
  if ((declared as ts.FunctionLikeDeclaration).body) return declared;
  const name = (declared as ts.MethodDeclaration).name?.getText();
  const siblings: readonly ts.Node[] = ts.isClassLikeDeclaration(
    declared.parent,
  )
    ? declared.parent.members
    : ts.isFunctionDeclaration(declared)
      ? declared.getSourceFile().statements
      : [];
  return (
    siblings.find(
      (m): m is ts.MethodDeclaration | ts.ConstructorDeclaration =>
        m.kind === declared.kind &&
        !!(m as ts.MethodDeclaration).body &&
        (m as ts.MethodDeclaration).name?.getText() === name,
    ) ?? declared
  );
}

/** The parameter an argument goes to, a rest parameter included. */
export function parameterOf(
  t: TransformerDelegate,
  call: ts.CallExpression | ts.NewExpression,
  value: ts.Expression,
): ts.ParameterDeclaration | undefined {
  const index = ts.indexInList(call.arguments, value);
  const declaration = calledDeclaration(t, call);
  if (index < 0 || !declaration) return undefined;
  const parameters = parametersOf(declaration);
  const last = parameters.at(-1);
  return parameters[index] ?? (last?.dotDotDotToken ? last : undefined);
}

function argumentType(
  t: TransformerDelegate,
  call: ts.CallExpression | ts.NewExpression,
  value: ts.Expression,
): Written | null {
  const index = ts.indexInList(call.arguments, value);
  const declaration = calledDeclaration(t, call);
  if (index < 0 || !declaration) return null;
  // `d.set(key, value)`, `d.get(key, default)`
  if (ts.isCallExpression(call) && takesDictionaryKey(t, call)) {
    const owner = typeOfExpression(t, call.expression.expression);
    return owner && index === 1 ? entryOf(t, owner, call.arguments[0]!) : null;
  }
  if (isInCycle(call)) return null;
  const parameters = parametersOf(declaration);
  return guarded(call, () => {
    const given = callArguments(t, call, declaration, (e) =>
      typeOfExpression(t, e),
    );
    // `const p: P[] = xs.map((x) => …)`: the place says what `U` is.
    const place = ts.isCallExpression(call) ? declaredPlace(t, call) : null;
    const args =
      place && declaration.type
        ? new Map([...matchParameters(t, declaration.type, place), ...given])
        : given;
    const type = parameterType(t, parameters, args, index);
    const param = parameters[index];
    if (type || !param || param.type || !param.initializer) return type;
    return typeOfExpression(t, param.initializer);
  });
}

function isInCycle(node: ts.Node): boolean {
  return visiting.has(node);
}

function elementPlace(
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
  const param = ts.getSignatureDeclaration(signature)?.parameters[0];
  return param &&
    ts.isParameterDeclaration(param) &&
    param.type &&
    !isAmbient(param)
    ? written(param.type)
    : null;
}

function propertyPlace(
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
