/** What Godot knows about a value while it parses the code that uses it. */

import * as ts from '../../typescript/index.ts';
import { isAmbient } from '../common/gd-names.ts';
import { isBoxed } from './captures.ts';
import {
  collectionType,
  contentType,
  emittedType,
  gdTypeOf,
  isTypedCollection,
} from './emitted-type.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  calledDeclaration,
  declarationsOf,
  typeOfExpression,
} from './value-type.ts';

/**
 * True when Godot can tell, while parsing, which member `access` names. For a
 * call it also reads the class off what an untyped variable starts with, for an
 * assignment it doesn't.
 */
export function isKnownMember(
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
  if (isHiddenInBox(t, node, hint)) return null;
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
  const hint = d && emittedType(t, d);
  return isTypedCollection(hint) && !isHiddenInBox(t, node, hint);
}

/**
 * A collection in the box of a captured variable: GDScript has no
 * `Array[Array[int]]`, so Godot doesn't know what is in it.
 */
export function isHiddenInBox(
  t: TransformerDelegate,
  id: ts.Node,
  gdType: string | null,
): boolean {
  return isTypedCollection(gdType) && isBoxed(t, id);
}
