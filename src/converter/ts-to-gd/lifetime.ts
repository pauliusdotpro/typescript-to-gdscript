/**
 * Objects without an owner. Godot frees a `RefCounted` object when nothing holds
 * it any more. A coroutine that waits doesn't hold its object, so the rest of it
 * would never run: it gets a variable that does. And a lambda that uses `this`
 * holds the object, so in a field of that object it keeps it alive forever.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient } from '../common/gd-names.ts';
import { lambdaIn } from './captures.ts';
import { freshName } from './fresh-names.ts';
import { storesRight, withoutOuterWrappers } from './operator-tokens.ts';
import { getEnclosingClass, isStaticContext } from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** Only counted objects have the engine's `get_reference_count()`. */
function isRefCounted(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration,
): boolean {
  const type = t.ctx.checker.getTypeAtLocation(cls);
  const counted = type.getProperty('get_reference_count');
  return ts.getDeclarations(counted).some(isAmbient);
}

/** True when `fn` itself has an `await`, not only a function in it. */
function waits(fn: ts.FunctionLikeDeclaration): boolean {
  const visit = (node: ts.Node): boolean => {
    if (ts.isAwaitExpression(node)) return true;
    if (ts.isForOfStatement(node) && node.awaitModifier) return true;
    return !ts.isFunctionLike(node) && !!node.forEachChild(visit);
  };
  return !!fn.body && visit(fn.body);
}

/** True when `node` uses the `this` of the class around it. */
function usesThis(node: ts.Node): boolean {
  if (
    node.kind === ts.SyntaxKind.ThisKeyword ||
    node.kind === ts.SyntaxKind.SuperKeyword
  ) {
    return true;
  }
  return !!node.forEachChild(usesThis);
}

/** True for a coroutine that needs its object after an `await`. */
export function holdsItsObject(t: TransformerDelegate, fn: ts.Node): boolean {
  const isMethod = ts.isMethodDeclaration(fn);
  if (!isMethod && !ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) {
    return false;
  }
  if (!waits(fn) || !fn.body || isStaticContext(fn.body)) return false;
  // Godot goes on with a method only while its object is there, whether it
  // uses it or not.
  if (!isMethod && !usesThis(fn.body)) return false;
  const cls = getEnclosingClass(fn);
  return !!cls && isRefCounted(t, cls);
}

/** `var _keep_self = self`, at the start of such a coroutine. */
export function emitObjectHolder(t: TransformerDelegate, fn: ts.Node): void {
  if (!holdsItsObject(t, fn)) return;
  const pos = t.getLineAndCol((fn as ts.FunctionLikeDeclaration).body!);
  t.emitter.writeLine(
    `var ${freshName(t, fn, '_keep_self')} = self # not freed while it waits`,
    pos.line,
    pos.col,
  );
}

const leakWarning = (where: string) =>
  `${where} holds a function that uses \`this\`, so Godot never frees this ` +
  'object: the function keeps it alive. Use a method, `this.method`, which ' +
  'has the same `this` and keeps nothing alive.';

/** Report a function that an object holds and that holds the object. */
export function checkLifetime(t: TransformerDelegate, node: ts.Node): void {
  if (ts.isPropertyDeclaration(node)) {
    const { initializer } = node;
    if (!initializer || t.isGdHelperCall(initializer, 'getset')) return;
    if (isStaticContext(initializer) || !isHeld(initializer)) return;
    report(t, node.name, node.name.getText());
  } else if (
    ts.isBinaryExpression(node) &&
    storesRight(node.operatorToken.kind)
  ) {
    const field = ownField(node.left);
    if (field && isHeld(node.right)) report(t, node.left, field);
  } else if (ts.isCallExpression(node)) {
    // `this.changed.connect(() => this.update())`, forever and not once.
    const callee = node.expression;
    if (!ts.isPropertyAccessExpression(callee)) return;
    if (callee.name.text !== 'connect' || node.arguments.length !== 1) return;
    const signal = ownField(callee.expression);
    const lambda = lambdaIn(node.arguments[0]);
    if (signal && lambda && usesThis(lambda)) report(t, callee, signal);
  }
}

/** `x` of `this.x` in an instance. */
function ownField(node: ts.Expression): string | null {
  const access = withoutOuterWrappers(node);
  return ts.isPropertyAccessExpression(access) &&
    access.expression.kind === ts.SyntaxKind.ThisKeyword &&
    !isStaticContext(access)
    ? access.name.text
    : null;
}

/** A function that uses `this`, alone or in an array or object. */
function isHeld(value: ts.Expression): boolean {
  const lambda = lambdaIn(value);
  if (lambda) return usesThis(lambda);
  const node = withoutOuterWrappers(value);
  if (ts.isArrayLiteralExpression(node)) return node.elements.some(isHeld);
  return (
    ts.isObjectLiteralExpression(node) &&
    node.properties.some(
      (p) => ts.isPropertyAssignment(p) && isHeld(p.initializer),
    )
  );
}

function report(t: TransformerDelegate, node: ts.Node, member: string): void {
  const cls = getEnclosingClass(node);
  if (!cls || !isRefCounted(t, cls)) return;
  // The class lets go of it at some point.
  const lets = new RegExp(
    `\\bthis\\.${member}(\\s*=\\s*null\\b|\\.disconnect\\b|\\.clear\\b)`,
  );
  if (lets.test(cls.getText())) return;
  t.addDiagnostic(node, 'warning', leakWarning(`\`${member}\``));
}
