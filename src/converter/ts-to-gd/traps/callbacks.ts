/**
 * Callbacks of the array methods that JavaScript has under the same name. Godot
 * calls them with the element only, and walks the memory the array had at first, so
 * a callback that changes the array gives holes or crashes the game. This follows
 * functions of the project; `library.ts` has what can be seen at the call itself.
 */

import * as ts from '../../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../../common/gd-names.ts';
import { lambdaIn } from '../captures.ts';
import { parametersOf } from '../declared-type.ts';
import { withoutOuterWrappers } from '../operator-tokens.ts';
import type { TransformerDelegate } from '../transformer-types.ts';

/** How many arguments Godot calls the callback with. */
const SHARED_METHODS = new Map([
  ['map', 1],
  ['filter', 1],
  ['reduce', 2],
]);

export function checkArrayCallback(
  t: TransformerDelegate,
  call: ts.Node,
): void {
  if (!ts.isCallExpression(call)) return;
  const callee = call.expression;
  const [callback] = call.arguments;
  if (!callback || !ts.isPropertyAccessExpression(callee)) return;
  const method = callee.name.text;
  const passed = SHARED_METHODS.get(method);
  if (passed === undefined) return;
  // A `map` of the user's own; on an `any` value it is most likely an array.
  const declarations = resolvedDeclarations(t.ctx.checker, callee.name);
  if (!declarations.every(isAmbient)) return;

  checkRestParameter(t, callback, method, passed);
  const body = functionBody(t, callback);
  // `callbackThatChanges` in `library.ts` reports what stands in the lambda.
  const isInPlace = lambdaIn(callback) !== null;
  if (body && changesList(t, body, callee.expression, isInPlace, new Set())) {
    const list = callee.expression.getText();
    t.addDiagnostic(
      callback,
      'error',
      `This function calls one that changes \`${list}\` while \`${method}\` is ` +
        'going through it, which can crash Godot. Change it afterwards, or go ' +
        `through \`${list}.duplicate()\`.`,
    );
  }
}

/**
 * `list.map(this.all)`, where `all` has a `...rest`: JavaScript passes the index
 * and the array there. For a parameter with a default, or a function written in
 * place, see `callbackWithIndex` in `library.ts`.
 */
function checkRestParameter(
  t: TransformerDelegate,
  callback: ts.Expression,
  method: string,
  passed: number,
): void {
  if (lambdaIn(callback)) return;
  const fn = declaredFunction(t, callback);
  const rest = (fn ? parametersOf(fn) : []).find((p) => p.dotDotDotToken);
  if (!rest) return;
  const given = passed === 1 ? 'the element' : 'the sum and the element';
  t.addDiagnostic(
    callback,
    'warning',
    `\`${method}\` passes only ${given} in Godot, not the index and the array, ` +
      `so \`...${rest.name.getText()}\` gets nothing else. ` +
      'Pass an arrow function that makes the call to say that you mean it.',
  );
}

type FunctionWithBody =
  | ts.MethodDeclaration
  | ts.FunctionDeclaration
  | ts.ArrowFunction
  | ts.FunctionExpression;

/** The user's function that a name stands for. */
function declaredFunction(
  t: TransformerDelegate,
  value: ts.Expression,
): FunctionWithBody | null {
  const node = withoutOuterWrappers(value);
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return null;
  }
  for (const d of resolvedDeclarations(t.ctx.checker, node)) {
    if (isAmbient(d)) continue;
    if (ts.isMethodDeclaration(d) || ts.isFunctionDeclaration(d)) return d;
    if (
      ts.isVariableDeclaration(d) &&
      ts.isVariableDeclarationList(d.parent) &&
      d.parent.flags & ts.NodeFlags.Const
    ) {
      return lambdaIn(d.initializer);
    }
  }
  return null;
}

function functionBody(
  t: TransformerDelegate,
  value: ts.Expression,
): ts.Node | undefined {
  return (lambdaIn(value) ?? declaredFunction(t, value))?.body;
}

/** True when running `body` calls a method that changes `list`. */
function changesList(
  t: TransformerDelegate,
  body: ts.Node,
  list: ts.Expression,
  onlyInCalls: boolean,
  seen: Set<ts.Node>,
): boolean {
  if (seen.has(body)) return false;
  seen.add(body);
  const visit = (node: ts.Node): boolean => {
    // A function in it runs later, if at all.
    if (ts.isFunctionLike(node)) return false;
    if (ts.isCallExpression(node)) {
      const callee = withoutOuterWrappers(node.expression);
      if (
        ts.isPropertyAccessExpression(callee) &&
        !onlyInCalls &&
        t.ctx.registry?.isConstMethod('Array', callee.name.text) === false &&
        isSameReference(t, callee.expression, list)
      ) {
        return true;
      }
      // `this.remove(x)`: the same `this`, so the same `this.list`.
      const isOwn =
        ts.isIdentifier(callee) ||
        (ts.isPropertyAccessExpression(callee) &&
          callee.expression.kind === ts.SyntaxKind.ThisKeyword);
      const called = isOwn ? functionBody(t, callee) : undefined;
      if (called && changesList(t, called, list, false, seen)) return true;
    }
    return !!node.forEachChild(visit);
  };
  return visit(body);
}

/** Two spellings of one variable or field: `list`, `this.a.list`. */
function isSameReference(
  t: TransformerDelegate,
  a: ts.Expression,
  b: ts.Expression,
): boolean {
  const [x, y] = [withoutOuterWrappers(a), withoutOuterWrappers(b)];
  if (x.kind === ts.SyntaxKind.ThisKeyword) return x.kind === y.kind;
  if (ts.isIdentifier(x) && ts.isIdentifier(y)) {
    if (x.text !== y.text) return false;
    const { checker } = t.ctx;
    const [d] = resolvedDeclarations(checker, x);
    return !!d && resolvedDeclarations(checker, y).includes(d);
  }
  return (
    ts.isPropertyAccessExpression(x) &&
    ts.isPropertyAccessExpression(y) &&
    x.name.text === y.name.text &&
    isSameReference(t, x.expression, y.expression)
  );
}
