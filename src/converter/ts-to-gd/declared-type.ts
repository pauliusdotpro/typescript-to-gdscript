/**
 * What the source says a value is, read off the written types.
 *
 * The checker erases what GDScript needs most: `int`, `float` and `number` are
 * one type to it, and so are `int[]` and `float[]`. The type nodes still say
 * it, so this follows them: through aliases, interfaces and type parameters,
 * from a declaration to the element, property or argument an expression names.
 * Where nothing is written the answer is null, never a guess.
 */

import * as ts from '../../typescript/index.ts';
import { isNumberType } from '../common/number-type.ts';
import {
  engineTypeName,
  isAmbient,
  resolvedDeclarations,
} from '../common/gd-names.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** A type node, with what the type parameters in it stand for. */
export interface Written {
  readonly node: ts.TypeNode;
  readonly args: TypeArguments;
}

type TypeArguments = ReadonlyMap<ts.Symbol, Written>;

const NO_ARGUMENTS: TypeArguments = new Map();

export function written(node: ts.TypeNode): Written {
  return { node, args: NO_ARGUMENTS };
}

/** Helper types whose members are those of their first argument. */
const SAME_AS_ARGUMENT = new Set([
  'Awaited',
  'NoInfer',
  'NonNullable',
  'Partial',
  'Promise',
  'PromiseLike',
  'Readonly',
  'Required',
  'TSOnly',
]);

function bind(
  t: TransformerDelegate,
  parameters: readonly ts.TypeParameterDeclaration[] | undefined,
  values: readonly ts.TypeNode[] | undefined,
  args: TypeArguments,
): TypeArguments {
  if (!parameters?.length) return NO_ARGUMENTS;
  const bound = new Map<ts.Symbol, Written>();
  parameters.forEach((p, i) => {
    const symbol = t.ctx.checker.getSymbolAtLocation(p.name);
    const node = values?.[i];
    if (symbol && node) bound.set(symbol, { node, args });
  });
  return bound;
}

function isNullish(node: ts.TypeNode): boolean {
  return (
    node.kind === ts.SyntaxKind.UndefinedKeyword ||
    (ts.isLiteralTypeNode(node) &&
      node.literal.kind === ts.SyntaxKind.NullKeyword)
  );
}

/** `T` for a type parameter `T` whose argument is known. */
export function withoutParameter(t: TransformerDelegate, w: Written): Written {
  while (ts.isTypeReferenceNode(w.node)) {
    const symbol = t.ctx.checker.getSymbolAtLocation(w.node.typeName);
    const value = symbol && w.args.get(symbol);
    if (!value) break;
    w = value;
  }
  return w;
}

/** The type itself: no alias, parentheses, `| null` or helper around it. */
export function resolveWritten(t: TransformerDelegate, w: Written): Written {
  // Aliases can be recursive.
  for (let depth = 0; depth < 50; depth++) {
    w = withoutParameter(t, w);
    const { node, args } = w;
    if (ts.isParenthesizedTypeNode(node) || ts.isOptionalTypeNode(node)) {
      w = { node: node.type, args };
    } else if (ts.isNamedTupleMember(node)) {
      w = { node: node.type, args };
    } else if (
      ts.isTypeOperatorNode(node) &&
      node.operator === ts.SyntaxKind.ReadonlyKeyword
    ) {
      w = { node: node.type, args };
    } else if (ts.isUnionTypeNode(node)) {
      const parts = node.types.filter((p) => !isNullish(p));
      if (parts.length !== 1) return w;
      w = { node: parts[0]!, args };
    } else if (
      ts.isIndexedAccessTypeNode(node) &&
      ts.isLiteralTypeNode(node.indexType) &&
      ts.isStringLiteral(node.indexType.literal)
    ) {
      const owner = { node: node.objectType, args };
      const member = memberOf(t, owner, node.indexType.literal.text);
      if (!member) return w;
      w = member;
    } else if (ts.isTypeReferenceNode(node)) {
      const next = followReference(t, node, args);
      if (!next) return w;
      w = next;
    } else {
      return w;
    }
  }
  return w;
}

function followReference(
  t: TransformerDelegate,
  node: ts.TypeReferenceNode,
  args: TypeArguments,
): Written | null {
  const name = node.typeName.getText();
  const declarations = resolvedDeclarations(t.ctx.checker, node.typeName);
  const isTypings = declarations.every(isAmbient);
  if (isTypings) {
    if (SAME_AS_ARGUMENT.has(name) && node.typeArguments?.length === 1) {
      return { node: node.typeArguments[0]!, args };
    }
    // GDScript has these; how the typings spell them doesn't matter.
    if (name === 'int' || name === 'float' || name === 'Dictionary') {
      return null;
    }
    if (engineTypeName(name, declarations, t.ctx.registry) !== undefined) {
      return null;
    }
  }
  const alias = declarations.find(ts.isTypeAliasDeclaration);
  if (!alias) return null;
  return {
    node: alias.type,
    args: bind(t, alias.typeParameters, node.typeArguments, args),
  };
}

/** `Dictionary<K, V>` / `Array<T>` by the name of the type and its arguments. */
function builtinArguments(
  t: TransformerDelegate,
  w: Written,
  ...names: string[]
): readonly Written[] | null {
  const { node, args } = w;
  if (!ts.isTypeReferenceNode(node) || !node.typeArguments) return null;
  if (!names.includes(node.typeName.getText())) return null;
  if (!resolvedDeclarations(t.ctx.checker, node.typeName).every(isAmbient)) {
    return null;
  }
  return node.typeArguments.map((arg) => ({ node: arg, args }));
}

/** The type of an array's elements, of the one at `index` in a tuple. */
export function elementOf(
  t: TransformerDelegate,
  array: Written,
  index?: number,
): Written | null {
  const w = resolveWritten(t, array);
  if (ts.isArrayTypeNode(w.node)) {
    return { node: w.node.elementType, args: w.args };
  }
  if (ts.isTupleTypeNode(w.node)) {
    if (index === undefined || index < 0) return null;
    const { elements } = w.node;
    const isRest = (e: ts.TypeNode) =>
      ts.isRestTypeNode(e) || (ts.isNamedTupleMember(e) && !!e.dotDotDotToken);
    const element = elements[Math.min(index, elements.length - 1)];
    if (!element) return null;
    if (isRest(element)) {
      const node = (element as ts.RestTypeNode | ts.NamedTupleMember).type;
      return elementOf(t, { node, args: w.args });
    }
    return index < elements.length && !elements.slice(0, index).some(isRest)
      ? { node: element, args: w.args }
      : null;
  }
  return builtinArguments(t, w, 'Array', 'ReadonlyArray')?.[0] ?? null;
}

/** The key and value types of a `Dictionary<K, V>`. */
export function dictionaryArguments(
  t: TransformerDelegate,
  dictionary: Written,
): readonly [Written, Written] | null {
  const args = builtinArguments(t, resolveWritten(t, dictionary), 'Dictionary');
  return args?.length === 2 ? [args[0]!, args[1]!] : null;
}

/** The type of the values of a dictionary type, whatever their keys. */
export function valueOf(t: TransformerDelegate, w: Written): Written | null {
  const dictionary = dictionaryArguments(t, w);
  if (dictionary) return dictionary[1];
  return findMember(t, resolveWritten(t, w), undefined);
}

/** The type of the member `name` of an object type or a class. */
export function memberOf(
  t: TransformerDelegate,
  w: Written,
  name: string,
): Written | null {
  const dictionary = dictionaryArguments(t, w);
  if (dictionary) return dictionary[1];
  const owner = resolveWritten(t, w);
  return findMember(t, owner, name) ?? findMember(t, owner, undefined);
}

/** A member by its name; the index signature for `undefined`. */
function findMember(
  t: TransformerDelegate,
  w: Written,
  name: string | undefined,
): Written | null {
  const { node, args } = w;
  if (ts.isTypeLiteralNode(node)) {
    return memberType(node.members, args, name);
  }
  if (ts.isMappedTypeNode(node)) {
    return node.type ? { node: node.type, args } : null;
  }
  if (ts.isIntersectionTypeNode(node) || ts.isUnionTypeNode(node)) {
    const found = node.types
      .map((part) =>
        findMember(t, resolveWritten(t, { node: part, args }), name),
      )
      .filter((m) => m !== null);
    // The members of a union may disagree.
    const texts = new Set(found.map((m) => m.node.getText()));
    return texts.size === 1 ? found[0]! : null;
  }
  if (!ts.isTypeReferenceNode(node)) return null;
  const declarations = resolvedDeclarations(t.ctx.checker, node.typeName);
  return memberOfDeclarations(t, declarations, node.typeArguments, args, name);
}

function memberOfDeclarations(
  t: TransformerDelegate,
  declarations: readonly ts.Declaration[],
  values: readonly ts.TypeNode[] | undefined,
  outer: TypeArguments,
  name: string | undefined,
): Written | null {
  const types = declarations.filter(
    (d) => ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d),
  );
  for (const d of types) {
    const args = bind(t, d.typeParameters, values, outer);
    const own = memberType(d.members, args, name);
    if (own) return own;
    for (const base of d.heritageClauses?.flatMap((c) => [...c.types]) ?? []) {
      const inherited = memberOfDeclarations(
        t,
        resolvedDeclarations(t.ctx.checker, ts.getHeritageBase(base)),
        base.typeArguments,
        args,
        name,
      );
      if (inherited) return inherited;
    }
  }
  return null;
}

function memberType(
  members: readonly (ts.TypeElement | ts.ClassElement)[],
  args: TypeArguments,
  name: string | undefined,
): Written | null {
  for (const m of members) {
    const isIt =
      name === undefined
        ? ts.isIndexSignatureDeclaration(m)
        : (ts.isPropertySignatureDeclaration(m) ||
            ts.isPropertyDeclaration(m) ||
            ts.isGetAccessorDeclaration(m)) &&
          (ts.isComputedPropertyName(m.name) ? false : m.name.text === name);
    if (!isIt) continue;
    const { type } = m as ts.PropertySignatureDeclaration;
    return type ? { node: type, args } : null;
  }
  return null;
}

/**
 * What the type parameters in `node` are, where the whole of it is `type`. A
 * number isn't told: `const f: float = ids.reduce((a, b) => a ^ b, 0)` counts
 * with ints until the result is stored.
 */
export function matchParameters(
  t: TransformerDelegate,
  node: ts.TypeNode,
  type: Written,
): TypeArguments {
  if (!ts.isTypeReferenceNode(node)) return NO_ARGUMENTS;
  const [argument] = node.typeArguments ?? [];
  if (argument && node.typeName.getText() === 'Array') {
    const element = elementOf(t, type);
    return element ? matchParameters(t, argument, element) : NO_ARGUMENTS;
  }
  const symbol = t.ctx.checker.getSymbolAtLocation(node.typeName);
  const value = t.ctx.checker.getTypeFromTypeNode(resolveWritten(t, type).node);
  return symbol &&
    ts.getDeclarations(symbol).some(ts.isTypeParameterDeclaration) &&
    !isNumberType(value)
    ? new Map([[symbol, type]])
    : NO_ARGUMENTS;
}

/** The function type a callback is written as. */
export function functionOf(
  t: TransformerDelegate,
  w: Written,
): { node: ts.FunctionTypeNode; args: TypeArguments } | null {
  const { node, args } = resolveWritten(t, w);
  return ts.isFunctionTypeNode(node) ? { node, args } : null;
}

/** The parameters of a signature without its `this`. */
export function parametersOf(
  node: ts.SignatureDeclaration,
): ts.ParameterDeclaration[] {
  return node.parameters.filter(
    (p): p is ts.ParameterDeclaration =>
      ts.isParameterDeclaration(p) && p.name.getText() !== 'this',
  );
}

/** The type of argument `index` of a function with these parameters. */
export function parameterType(
  t: TransformerDelegate,
  parameters: readonly ts.ParameterDeclaration[],
  args: TypeArguments,
  index: number,
): Written | null {
  const last = parameters.length - 1;
  const p = parameters[Math.min(index, last)];
  if (!p?.type) return null;
  const type = { node: p.type, args };
  if (p.dotDotDotToken) return elementOf(t, type, index - last);
  return index <= last ? type : null;
}

/** What the type parameters of a called function stand for in this call. */
export function callArguments(
  t: TransformerDelegate,
  call: ts.CallExpression | ts.NewExpression,
  declaration: ts.SignatureDeclaration,
  typeOf: (e: ts.Expression) => Written | null,
): TypeArguments {
  const own = bind(
    t,
    declaration.typeParameters,
    call.typeArguments,
    NO_ARGUMENTS,
  );
  const owner = declaration.parent;
  const callee = call.expression;
  if (ts.isFunctionTypeNode(declaration)) {
    const type = typeOf(callee);
    const fn = type && functionOf(t, type);
    return fn?.node === declaration ? new Map([...own, ...fn.args]) : own;
  }
  if (
    !ts.isPropertyAccessExpression(callee) ||
    !(ts.isInterfaceDeclaration(owner) || ts.isClassDeclaration(owner)) ||
    !owner.typeParameters
  ) {
    return own;
  }
  const receiver = typeOf(callee.expression);
  if (!receiver) return own;
  const array = elementOf(t, receiver);
  if (array && owner.name?.text === 'Array') {
    const symbol = t.ctx.checker.getSymbolAtLocation(
      owner.typeParameters[0]!.name,
    );
    return symbol ? new Map([...own, [symbol, array]]) : own;
  }
  const { node, args } = resolveWritten(t, receiver);
  if (
    !ts.isTypeReferenceNode(node) ||
    !resolvedDeclarations(t.ctx.checker, node.typeName).includes(owner)
  ) {
    return own;
  }
  return new Map([
    ...own,
    ...bind(t, owner.typeParameters, node.typeArguments, args),
  ]);
}

/**
 * What the types written in a callback say about type parameters:
 * `reduce((all: int[], x) => …, [])` starts with an `int[]`.
 */
export function callbackArguments(
  t: TransformerDelegate,
  call: ts.CallExpression | ts.NewExpression,
  declaration: ts.SignatureDeclaration,
): TypeArguments {
  const found = parametersOf(declaration).flatMap(({ type: wanted }, i) => {
    const arg = call.arguments?.[i];
    if (!arg || !wanted || !ts.isFunctionTypeNode(wanted)) return [];
    if (!ts.isArrowFunction(arg) && !ts.isFunctionExpression(arg)) return [];
    const own = parametersOf(arg);
    return parametersOf(wanted).flatMap((p, j) => {
      const type = own[j]?.type;
      return p.type && type
        ? [...matchParameters(t, p.type, written(type))]
        : [];
    });
  });
  return new Map(found);
}
