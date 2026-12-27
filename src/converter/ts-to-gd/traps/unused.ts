/** Calls and names that do nothing: a result nobody takes, a method not called. */

import * as ts from '../../../typescript/index.ts';
import { parametersOf } from '../declared-type.ts';
import { effectiveNode } from '../effective-parent.ts';
import { withoutOuterWrappers } from '../operator-tokens.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { declarationsOf } from '../value-type.ts';
import {
  builtInOf,
  isFunctionValue,
  isUntyped,
  methodCall,
  partsOf,
  sourceOf,
  typeOf,
} from './values.ts';

/** Their `const` methods run other code: `call`, `emit`. */
const RUNS_CODE = new Set(['Callable', 'Signal']);

/** `v.normalized();` returns the new vector and leaves `v` as it was. */
export function checkUnusedResult(t: TransformerDelegate, node: ts.Node): void {
  if (!ts.isExpressionStatement(node)) return;
  const made = methodCall(withoutOuterWrappers(node.expression));
  if (!made) return;
  // `gd.ops.add(a, b);` changes neither of them.
  if (made.base.getText() === 'gd.ops') {
    t.addDiagnostic(
      node,
      'error',
      `Nothing uses the result of \`gd.ops.${made.method}\`, which changes ` +
        `nothing. Assign it: \`a = gd.ops.${made.method}(a, b)\`.`,
    );
    return;
  }
  const type = builtInOf(t, made.owner);
  if (!type || RUNS_CODE.has(type)) return;
  if (!t.ctx.registry?.isConstMethod(type, made.method)) return;
  if (typeOf(t, made.call).flags & ts.TypeFlags.Void) return;
  // A callback may be what the call is for.
  if (made.args.some((arg) => isFunctionValue(t, arg))) return;
  t.addDiagnostic(
    node,
    'error',
    `Nothing uses the result: \`${made.method}\` leaves ` +
      `\`${sourceOf(made.owner)}\` as it is and returns something new. Assign ` +
      'the result, or remove the line.',
  );
}

const TEXT_FUNCTIONS = /^(str|String|print\w*|push_error|push_warning)$/;

/**
 * `s.length` without `()`. It is a number in JavaScript, and here the method
 * itself, so a text shows `String::length`. TypeScript only reports it where a
 * number is needed.
 */
export function checkMethodValue(t: TransformerDelegate, node: ts.Node): void {
  if (
    !ts.isPropertyAccessExpression(node) &&
    !ts.isElementAccessExpression(node)
  ) {
    return;
  }
  const name = memberName(t, node);
  if (name === null) return;
  const outer = effectiveNode(node);
  const { parent } = outer;
  if (
    (ts.isCallExpression(parent) || ts.isPropertyAccessExpression(parent)) &&
    parent.expression === outer
  ) {
    return;
  }
  if (!isFunctionValue(t, node)) return;
  const type = builtInOf(t, node.expression);
  // `d['size']` reads a key.
  if (type === 'Dictionary' && ts.isElementAccessExpression(node)) return;
  const inText = isInText(t, outer as ts.Expression);
  if (type) {
    if (!inText && !isMeantAsValue(t, node, type, name)) return;
  } else if (!inText || !declarationsOf(t, node).some(ts.isMethodDeclaration)) {
    return;
  }
  t.addDiagnostic(
    node,
    'error',
    `\`${sourceOf(node)}\` is the method itself, not its result. ` +
      `Write \`${sourceOf(node.expression)}` +
      `${node.questionDotToken ? '?.' : '.'}${name}()\`.`,
  );
}

/** `length` of `s.length`, `s['length']` and `s[k]` with `const k = 'length'`. */
export function memberName(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression | ts.ElementAccessExpression,
): string | null {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  const key = typeOf(t, node.argumentExpression);
  return key.isStringLiteralType() ? key.value : null;
}

/** A place that turns any value into text. */
function isInText(t: TransformerDelegate, node: ts.Expression): boolean {
  const { parent } = node;
  if (ts.isTemplateSpan(parent)) return true;
  if (ts.isCallExpression(parent)) {
    return (
      ts.isIdentifier(parent.expression) &&
      TEXT_FUNCTIONS.test(parent.expression.text)
    );
  }
  if (
    !ts.isBinaryExpression(parent) ||
    parent.operatorToken.kind !== ts.SyntaxKind.PlusToken
  ) {
    return false;
  }
  const other = parent.left === node ? parent.right : parent.left;
  return partsOf(typeOf(t, other)).some(
    (part) => !!(part.flags & ts.TypeFlags.StringLike),
  );
}

/** A method that only tells something (`size`), where no function is expected. */
function isMeantAsValue(
  t: TransformerDelegate,
  node: ts.Expression,
  type: string,
  name: string,
): boolean {
  if (!t.ctx.registry?.isConstMethod(type, name)) return false;
  // Of `s?.length` as well, which may be `undefined`.
  const needsArguments = partsOf(typeOf(t, node))
    .flatMap((part) => ts.getCallSignatures(part))
    .every((signature) => {
      const declaration = ts.getSignatureDeclaration(signature);
      const [first] = declaration ? parametersOf(declaration) : [];
      return !!first && !first.questionToken && !first.dotDotDotToken;
    });
  if (needsArguments) return false;
  const expected = t.ctx.checker.getContextualType(node);
  return (
    !expected ||
    isUntyped(expected) ||
    !partsOf(expected).some(
      (part) =>
        ts.getCallSignatures(part).length > 0 ||
        part.getSymbol()?.name === 'Function',
    )
  );
}
