/**
 * What GDScript knows about a place once it is converted: the type hint a
 * declaration goes out with, and whether Godot sees it while it parses the code
 * that writes there. A hint converts a number and types a literal; without one
 * the value stays what it was made as.
 */

import * as ts from '../../typescript/index.ts';
import {
  nullableGdType,
  tsTypeNodeToGdType,
  typedArrayGdType,
  typedDictionaryGdType,
} from '../common/index.ts';
import {
  engineTypeName,
  isAmbient,
  resolvedDeclarations,
} from '../common/gd-names.ts';
import { isCallableValueCall } from './callable-call.ts';
import {
  dictionaryArguments,
  elementOf,
  resolveWritten,
  withoutParameter,
  type Written,
} from './declared-type.ts';
import { inferredFloat } from './float-slot.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { provenDictionaryType } from './typed-dictionary.ts';
import {
  calledDeclaration,
  declarationsOf,
  dictionaryPlace,
  destinationOf,
  getsetProperty,
  parameterOf,
  typeOfExpression,
} from './value-type.ts';

export function gdTypeOf(
  t: TransformerDelegate,
  node: ts.TypeNode | undefined,
  nullable = false,
): string | null {
  if (!node) return null;
  const sourceFile = node.getSourceFile();
  return (nullable ? nullableGdType : tsTypeNodeToGdType)(
    node,
    t.ctx.checker,
    sourceFile === t.ctx.sourceFile ? t.currentClassName : undefined,
    t.ctx.registry,
  );
}

/** True for `Array[T]` and `Dictionary[K, V]`. */
export function isTypedCollection(
  gdType: string | null | undefined,
): gdType is string {
  return !!gdType && /^(Array|Dictionary)\[/.test(gdType);
}

/** `Unit.Kind` and, inside `Unit`, `Kind` are one type. */
export function isSameType(a: string | null, b: string): boolean {
  const unqualified = (type: string) => type.replace(/\w+\./g, '');
  return !!a && unqualified(a) === unqualified(b);
}

/**
 * The runtime type a value of a written collection type should carry:
 * `Array[int]` for `int[]`, an alias of it included. Null for anything else,
 * and for a collection GDScript can't type.
 */
export function collectionType(
  t: TransformerDelegate,
  type: Written,
): string | null {
  const direct = withoutParameter(t, type);
  if (isTsOnly(direct.node)) return null;
  const w = resolveWritten(t, type);
  const element = elementOf(t, w);
  const gdOf = (part: Written) =>
    gdTypeOf(t, withoutParameter(t, part).node) ?? null;
  if (element) {
    const gdType = typedArrayGdType(gdOf(element));
    return isTypedCollection(gdType) ? gdType : null;
  }
  const args = dictionaryArguments(t, w);
  if (!args) return null;
  const gdType = typedDictionaryGdType(gdOf(args[0]), gdOf(args[1]));
  return isTypedCollection(gdType) ? gdType : null;
}

function isTsOnly(node: ts.TypeNode): boolean {
  return ts.isTypeReferenceNode(node) && node.typeName.getText() === 'TSOnly';
}

/** The type hint a declaration goes out with, null for none. */
export function emittedType(
  t: TransformerDelegate,
  d: ts.Declaration,
): string | null {
  if (ts.isGetAccessorDeclaration(d) || ts.isSetAccessorDeclaration(d)) {
    return accessorType(t, d);
  }
  if (ts.isParameterDeclaration(d)) {
    if (d.dotDotDotToken) return null;
    // Godot gives a setter's parameter the type of the property.
    if (ts.isSetAccessorDeclaration(d.parent)) return accessorType(t, d.parent);
    const property = getsetProperty(t, d.parent.parent?.parent);
    if (property) return emittedType(t, property);
    const isNull = d.initializer?.kind === ts.SyntaxKind.NullKeyword;
    const type = gdTypeOf(t, d.type, !!d.questionToken || isNull);
    return provenDictionaryType(t, d, type) ?? inferredFloat(t, d);
  }
  if (ts.isPropertyDeclaration(d) || ts.isVariableDeclaration(d)) {
    const init = d.initializer;
    const type =
      init && t.isGdHelperCall(init, 'getset')
        ? ((init as ts.CallExpression).typeArguments?.[0] ?? d.type)
        : d.type;
    const optional = ts.isPropertyDeclaration(d) && ts.isOptionalProperty(d);
    return (
      provenDictionaryType(t, d, gdTypeOf(t, type, optional)) ??
      inferredFloat(t, d)
    );
  }
  // A member of a converted script in the generated typings. In the user's own
  // object types a property is a dictionary key.
  if (ts.isPropertySignatureDeclaration(d) && isAmbient(d)) {
    return gdTypeOf(t, d.type, ts.isOptionalProperty(d));
  }
  return null;
}

function accessorType(
  t: TransformerDelegate,
  d: ts.AccessorDeclaration,
): string | null {
  if (!ts.isClassLikeDeclaration(d.parent)) return null;
  const name = d.name.getText();
  const pair = d.parent.members.filter(
    (m): m is ts.AccessorDeclaration =>
      ts.isAccessorDeclaration(m) && m.name.getText() === name,
  );
  const type =
    pair.find(ts.isGetAccessorDeclaration)?.type ??
    pair.find(ts.isSetAccessorDeclaration)?.parameters[0]?.type;
  return gdTypeOf(t, type);
}

/** The place a value goes into, as Godot sees it. */
export interface GdPlace {
  /** Its type hint: a number is converted to it. */
  gdType: string | null;
  /** Godot also knows it while parsing, so it types a literal written there. */
  typesLiteral: boolean;
  /** Someone else calls the function the value goes to: a lambda, a signal. */
  isHandedOver?: boolean;
  /** The engine's own code takes the value, which converts what it gets. */
  isEngine?: boolean;
}

const UNTYPED: GdPlace = { gdType: null, typesLiteral: false };

export function gdPlaceOf(
  t: TransformerDelegate,
  node: ts.Expression,
): GdPlace {
  const to = destinationOf(node);
  if (!to) return UNTYPED;
  const place = placeIn(t, to.parent, to.value);
  return to.inConditional ? { ...place, typesLiteral: false } : place;
}

function placeIn(
  t: TransformerDelegate,
  parent: ts.Node,
  value: ts.Expression,
): GdPlace {
  if (
    ts.isVariableDeclaration(parent) ||
    ts.isPropertyDeclaration(parent) ||
    ts.isParameterDeclaration(parent)
  ) {
    return { gdType: emittedType(t, parent), typesLiteral: true };
  }
  if (ts.isReturnStatement(parent) || ts.isArrowFunction(parent)) {
    const fn = ts.isArrowFunction(parent)
      ? parent
      : ts.findAncestor(parent, ts.isFunctionLike);
    const type =
      fn && ts.isGetAccessorDeclaration(fn)
        ? accessorType(t, fn)
        : gdTypeOf(t, fn && ts.getReturnTypeNode(fn));
    return { gdType: type, typesLiteral: true };
  }
  if (ts.isBinaryExpression(parent)) return targetPlace(t, parent.left);
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
    return argumentPlace(t, parent, value);
  }
  if (ts.isPropertyAssignment(parent)) {
    const property = getsetProperty(t, parent.parent);
    if (property) {
      return { gdType: emittedType(t, property), typesLiteral: true };
    }
  }
  if (
    ts.isArrayLiteralExpression(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isShorthandPropertyAssignment(parent)
  ) {
    // The literal around it goes out typed for its own place, or not at all.
    const literal = ts.isArrayLiteralExpression(parent)
      ? parent
      : (parent.parent as ts.ObjectLiteralExpression);
    return {
      gdType: contentType(literalType(t, literal)),
      typesLiteral: false,
    };
  }
  return UNTYPED;
}

/** `int` for `Array[int]` and `Dictionary[String, int]`. */
export function contentType(gdType: string | null): string | null {
  return (
    /^(?:Array\[|Dictionary\[[^,]+, )(.*)\]$/.exec(gdType ?? '')?.[1] ?? null
  );
}

function literalType(
  t: TransformerDelegate,
  literal: ts.ArrayLiteralExpression | ts.ObjectLiteralExpression,
): string | null {
  const type = dictionaryPlace(t, literal);
  return type && collectionType(t, type);
}

function targetPlace(t: TransformerDelegate, target: ts.Expression): GdPlace {
  while (
    ts.isParenthesizedExpression(target) ||
    ts.isNonNullExpression(target) ||
    ts.isAsExpression(target)
  ) {
    target = target.expression;
  }
  if (ts.isElementAccessExpression(target)) {
    if (isEngineValue(t, target.expression)) return ENGINE;
    const owner = typeOfExpression(t, target.expression);
    const gdType = owner && collectionType(t, owner);
    return { gdType: contentType(gdType), typesLiteral: false };
  }
  const [d] = declarationsOf(t, target);
  if (!d) return UNTYPED;
  if (isEngine(t, d)) return ENGINE;
  const gdType = emittedType(t, d);
  if (!ts.isPropertyAccessExpression(target)) {
    return { gdType, typesLiteral: true };
  }
  // `d.key = v` writes to a dictionary.
  if (gdType === null) {
    const owner = typeOfExpression(t, target.expression);
    const type = owner && collectionType(t, owner);
    return { gdType: contentType(type), typesLiteral: false };
  }
  return { gdType, typesLiteral: isKnownMember(t, target, false) };
}

/** A `Vector2` or a packed array, which convert what is stored in them. */
function isEngineValue(t: TransformerDelegate, node: ts.Expression): boolean {
  const { checker, registry } = t.ctx;
  const symbol = checker
    .getNonNullableType(checker.getTypeAtLocation(node))
    .getSymbol();
  const name = symbol?.name;
  return (
    !!name &&
    name !== 'Array' &&
    name !== 'Dictionary' &&
    !!registry?.isConstructor(name) &&
    ts.getDeclarations(symbol).every(isAmbient)
  );
}

const HANDED_OVER: GdPlace = { ...UNTYPED, isHandedOver: true };

const ENGINE: GdPlace = { gdType: null, typesLiteral: false, isEngine: true };

function argumentPlace(
  t: TransformerDelegate,
  call: ts.CallExpression | ts.NewExpression,
  value: ts.Expression,
): GdPlace {
  const param = parameterOf(t, call, value);
  if (!param) return UNTYPED;
  const callee = call.expression;
  if (isEngine(t, param)) {
    // The typings' own collections and signals take a value as it is.
    if (!isPassedOn(t, param)) return ENGINE;
    // `d.get(key, 1)` hands it back as it is.
    if (param.name.getText().startsWith('default')) return UNTYPED;
    const owner =
      ts.isPropertyAccessExpression(callee) &&
      typeOfExpression(t, callee.expression);
    const type = owner ? collectionType(t, owner) : null;
    const isSignal = ts.isClassDeclaration(param.parent.parent);
    return {
      gdType: contentType(type),
      typesLiteral: false,
      isHandedOver: isSignal,
    };
  }
  const isCallable =
    ts.isCallExpression(call) && isCallableValueCall(t, callee);
  // A lambda's own hints are not known where it is called.
  if (isCallable || ts.isFunctionTypeNode(param.parent)) return HANDED_OVER;
  return {
    gdType: emittedType(t, param),
    typesLiteral:
      !ts.isPropertyAccessExpression(callee) || isKnownMember(t, callee, true),
  };
}

/** True for a parameter whose type comes from its receiver: `append(value: T)`. */
function isPassedOn(
  t: TransformerDelegate,
  param: ts.ParameterDeclaration,
): boolean {
  const mentions = (n: ts.Node): boolean =>
    (ts.isIdentifier(n) &&
      resolvedDeclarations(t.ctx.checker, n).some(
        ts.isTypeParameterDeclaration,
      )) ||
    !!n.forEachChild(mentions);
  return !!param.type && mentions(param.type);
}

/**
 * Whether the engine declares this. Its own code converts what it gets. A
 * declaration of an addon is ambient as well, but stands for GDScript.
 */
export function isEngine(t: TransformerDelegate, d: ts.Declaration): boolean {
  if (!isAmbient(d)) return false;
  const owner = ts.findAncestor(
    d,
    (n) => ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n),
  ) as ts.ClassDeclaration | ts.InterfaceDeclaration | undefined;
  return (
    !owner?.name ||
    engineTypeName(owner.name.text, [owner], t.ctx.registry) !== undefined
  );
}

// ─── What Godot knows while parsing ──────────────────────────

/**
 * True when Godot can tell, while parsing, which member `access` names. For a
 * call it also reads the class off what an untyped variable starts with, for an
 * assignment it doesn't.
 */
function isKnownMember(
  t: TransformerDelegate,
  access: ts.PropertyAccessExpression,
  forCall: boolean,
): boolean {
  const owner = knownType(t, access.expression, forCall);
  return !!owner?.getProperty(access.name.text);
}

function knownType(
  t: TransformerDelegate,
  node: ts.Expression,
  forCall: boolean,
): ts.Type | null {
  const { checker } = t.ctx;
  // A cast is erased, so Godot doesn't hear of it.
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    node = node.expression;
  }
  const own = () => checker.getNonNullableType(checker.getTypeAtLocation(node));
  if (
    node.kind === ts.SyntaxKind.ThisKeyword ||
    node.kind === ts.SyntaxKind.SuperKeyword ||
    ts.isNewExpression(node)
  ) {
    return own();
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    if (
      ts.isPropertyAccessExpression(callee) &&
      !isKnownMember(t, callee, true)
    ) {
      return null;
    }
    const type = calledDeclaration(t, node)?.type;
    return hintedType(t, gdTypeOf(t, type), type);
  }
  if (ts.isElementAccessExpression(node)) {
    const owner = typeOfExpression(t, node.expression);
    const element = contentType(owner && collectionType(t, owner));
    if (!element || /^(Array|Dictionary)$/.test(element)) return null;
    return isHinted(t, node.expression, forCall) ? own() : null;
  }
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return null;
  }
  if (
    ts.isPropertyAccessExpression(node) &&
    !isKnownMember(t, node, forCall) &&
    !declarationsOf(t, node.expression).some(ts.isModuleDeclaration)
  ) {
    return null;
  }
  const [d] = declarationsOf(t, node);
  if (!d) return null;
  if (ts.isClassDeclaration(d) || ts.isSourceFile(d)) return own();
  // An autoload or an engine singleton.
  if (ts.isVariableDeclaration(d) && isAmbient(d)) return own();
  const hint = emittedType(t, d);
  if (hint) return hintedType(t, hint, (d as ts.VariableDeclaration).type);
  return forCall &&
    ts.isVariableDeclaration(d) &&
    ts.isVariableDeclarationList(d.parent) &&
    !!(d.parent.flags & ts.NodeFlags.Const) &&
    d.initializer
    ? knownType(t, d.initializer, forCall)
    : null;
}

function hintedType(
  t: TransformerDelegate,
  hint: string | null,
  type: ts.TypeNode | undefined,
): ts.Type | null {
  if (!hint || !type) return null;
  const { checker } = t.ctx;
  return checker.getNonNullableType(checker.getTypeFromTypeNode(type));
}

/** True for an array or dictionary whose element type Godot knows. */
function isHinted(
  t: TransformerDelegate,
  node: ts.Expression,
  forCall: boolean,
): boolean {
  while (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node)) {
    node = node.expression;
  }
  if (ts.isPropertyAccessExpression(node) && !isKnownMember(t, node, forCall)) {
    return false;
  }
  const [d] = declarationsOf(t, node);
  return !!d && isTypedCollection(emittedType(t, d));
}
