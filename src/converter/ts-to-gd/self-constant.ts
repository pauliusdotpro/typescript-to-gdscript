/**
 * `const _FooScript = preload("res://foo.gd")` in `foo.gd` itself: the name an
 * anonymous class (`_Foo`, no `class_name`) has for its own script, where
 * `self` and the bare name mean something else (`own-class-ref.ts`).
 */
import * as ts from '../../typescript/index.ts';
import { isAnonymousClassName } from '../common/index.ts';
import { ownMembers, subclassesOf } from './class-chain.ts';
import { computeImportPath } from './imports.ts';
import { emitVariableConstant } from './namespace-constants.ts';
import {
  getEnclosingClass,
  isStaticContext,
  resolveOwnClassRef,
} from './own-class-ref.ts';
import { isBuiltinCall } from './script-member-name.ts';
import type { TransformerDelegate } from './transformer-types.ts';

export const selfConstant = (className: string) => `${className}Script`;

/** A static function that a child has as well: `self.f()` would run that one. */
function isReplacedBelow(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration | undefined,
  name: string,
): boolean {
  return (
    !!cls &&
    ownMembers(cls, name, true).some(ts.isMethodDeclaration) &&
    subclassesOf(t.ctx, cls).some((c) => ownMembers(c, name, true).length > 0)
  );
}

/**
 * What to put in front of a member that is reached through the class around it
 * (`this.x` in a static one, `ClassName.x`), or null for any other access.
 */
export function ownClassPrefix(
  t: TransformerDelegate,
  object: ts.Expression,
  member: string,
  className = t.currentClassName,
): string | null {
  const ref = resolveOwnClassRef(object, member, className);
  if (ref.kind === 'fallthrough') return null;
  const isScript =
    ref.kind === 'script' ||
    // The bare name would be Godot's.
    (ref.text === '' && isBuiltinCall(t, member)) ||
    (ref.text === 'self.' &&
      isReplacedBelow(t, getEnclosingClass(object), member));
  return isScript ? `${selfConstant(className)}.` : ref.text;
}

/** The anonymous class around `node`, as a value. */
export function ownClassValue(
  t: TransformerDelegate,
  node: ts.Node,
): string | null {
  const className = t.currentClassName;
  return namesItself(node, className) ? selfConstant(className) : null;
}

function namesItself(node: ts.Node, className: string): boolean {
  if (!isAnonymousClassName(className)) return false;
  if (ts.isIdentifier(node)) return node.text === className;
  return (
    node.kind === ts.SyntaxKind.ThisKeyword &&
    isStaticContext(node) &&
    getEnclosingClass(node)?.name?.text === className
  );
}

/** The line that declares the constant, when anything in the file needs it. */
export function selfConstantLine(
  t: TransformerDelegate,
  className: string,
): string | null {
  if (!isAnonymousClassName(className)) return null;
  const name = selfConstant(className);
  const isNeeded = (node: ts.Node): boolean => {
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) {
      return false;
    }
    if (ts.isPropertyAccessExpression(node)) {
      const { expression } = node;
      const prefix = ownClassPrefix(t, expression, node.name.text, className);
      if (prefix !== null) return prefix === `${name}.`;
      return isNeeded(expression);
    }
    if (
      ts.isIdentifier(node) &&
      emitVariableConstant(t, node)?.startsWith(`${name}.`)
    ) {
      return true;
    }
    if (ts.isExpression(node) && namesItself(node, className)) {
      return !isDeclarationName(node);
    }
    return !!node.forEachChild(isNeeded);
  };
  if (!isNeeded(t.ctx.sourceFile)) return null;
  const path = computeImportPath(t.ctx.filePath, t.ctx);
  return path ? `const ${name} = preload("${path}")` : null;
}

const isDeclarationName = (node: ts.Node) =>
  (node.parent as { name?: ts.Node }).name === node;
