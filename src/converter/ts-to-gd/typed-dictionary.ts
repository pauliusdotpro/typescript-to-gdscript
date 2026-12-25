/**
 * Typed dictionaries (`Dictionary[K, V]`) in declarations.
 *
 * Godot tags a dictionary with its element types when it is created, and a
 * typed variable, parameter or property takes only one with the same tag. A
 * declaration therefore keeps its element types only if the value it starts
 * with has them. What happens to the values is `typed-collection.ts`.
 */

import * as ts from '../../typescript/index.ts';
import { tsTypeNodeToGdType, typedDictionaryGdType } from '../common/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { isSameType, isTypedCollection } from './emitted-type.ts';
import { isOrNullCall } from './gd-cast.ts';
import { runtimeType } from './runtime-type.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** `Dictionary<K, V>()` — a dictionary with written types, and no content. */
export function isEmptyTypedDictionary(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  return (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'Dictionary' &&
    node.arguments.length === 0 &&
    node.typeArguments?.length === 2 &&
    resolvedDeclarations(t.ctx.checker, node.expression).every(isAmbient)
  );
}

export function isDictionaryLiteral(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  return (
    ts.isObjectLiteralExpression(node) ||
    t.isGdHelperCall(node, 'dict') ||
    isEmptyTypedDictionary(t, node)
  );
}

type Declared =
  ts.VariableDeclaration | ts.PropertyDeclaration | ts.ParameterDeclaration;

/**
 * The GDScript type of a variable, field or parameter, `gdType` being the one
 * its written type gives: a typed dictionary only when the initializer is one.
 * A declaration without a written type takes the one its initializer spells,
 * `Dictionary<K, V>()` or `gd.dict<K, V>([...])`.
 */
export function provenDictionaryType(
  t: TransformerDelegate,
  node: Declared,
  gdType: string | null,
): string | null {
  // Whoever calls a lambda may not know its parameters, and Godot refuses a
  // dictionary without the types.
  if (ts.isParameterDeclaration(node) && isLambda(node.parent)) {
    return gdType?.startsWith('Dictionary[') ? 'Dictionary' : gdType;
  }
  const init = node.initializer;
  if (!init || t.isGdHelperCall(init, 'getset')) return gdType;
  if (!node.type) {
    if (!ts.isCallExpression(init) || !isDictionaryLiteral(t, init)) {
      return gdType;
    }
    const written = init.typeArguments;
    if (written?.length !== 2) return gdType;
    const [key, value] = written.map((arg) =>
      tsTypeNodeToGdType(
        arg,
        t.ctx.checker,
        t.currentClassName,
        t.ctx.registry,
      ),
    );
    const type = typedDictionaryGdType(key!, value!);
    return isTypedCollection(type) ? type : gdType;
  }
  return typeWithInitializer(t, gdType, init);
}

const starting = new Set<ts.Node>();

/** `gdType`, without element types that the initial value doesn't have. */
export function typeWithInitializer(
  t: TransformerDelegate,
  gdType: string | null,
  init: ts.Expression,
): string | null {
  if (!gdType?.startsWith('Dictionary[')) return gdType;
  const value = withoutWrappers(init);
  if (value.kind === ts.SyntaxKind.NullKeyword) return gdType;
  if (isDictionaryLiteral(t, value) || ts.isConditionalExpression(value)) {
    // A literal is given the types of its place, in a conditional too.
    const values = branches(value);
    if (values.every((v) => isDictionaryLiteral(t, withoutWrappers(v)))) {
      return gdType;
    }
  }
  // Two declarations may start with each other.
  if (starting.has(init)) return 'Dictionary';
  starting.add(init);
  try {
    const type = runtimeType(t, init, 'hints');
    return type && isSameType(type, gdType) ? gdType : 'Dictionary';
  } finally {
    starting.delete(init);
  }
}

function branches(node: ts.Expression): ts.Expression[] {
  const value = withoutWrappers(node);
  return ts.isConditionalExpression(value)
    ? [...branches(value.whenTrue), ...branches(value.whenFalse)]
    : [value];
}

function isLambda(node: ts.Node): boolean {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

/** `as`, `!`, `satisfies`, `await`, parentheses, `gd.orNull(x)`: the value. */
export function withoutWrappers(node: ts.Expression): ts.Expression {
  for (;;) {
    if (
      ts.isParenthesizedExpression(node) ||
      ts.isNonNullExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isTypeAssertion(node) ||
      ts.isAwaitExpression(node)
    ) {
      node = node.expression;
    } else if (isOrNullCall(node) && node.arguments.length === 1) {
      node = node.arguments[0]!;
    } else {
      return node;
    }
  }
}
