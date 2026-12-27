/**
 * `this` in functions. A GDScript method belongs to its object, and a lambda has
 * the `self` of the function it is written in, as an arrow function has. Neither
 * gets its `this` from the call. So a `function` that uses `this` is reported,
 * and so is a value for `this` in `call` or `bind`, which Godot takes for an
 * argument.
 */

import * as ts from '../../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../../common/gd-names.ts';
import { inlineGetsetProperty } from '../accessor-field.ts';
import { parametersOf } from '../declared-type.ts';
import { withoutOuterWrappers } from '../operator-tokens.ts';
import type { TransformerDelegate } from '../transformer-types.ts';

const FUNCTION_THIS_ERROR =
  '`this` in a `function` is the object that the function is called on. A ' +
  'GDScript function outside of a class has none, and `self` in a lambda is ' +
  'the class around it. Use an arrow function for that class, and the ' +
  'variable or a parameter for another object.';

export function checkFunctionThis(t: TransformerDelegate, node: ts.Node): void {
  if (node.kind !== ts.SyntaxKind.ThisKeyword) return;
  const fn = ts.findAncestor(
    node,
    (n) =>
      (ts.isFunctionLike(n) && !ts.isArrowFunction(n)) ||
      ts.isPropertyDeclaration(n),
  );
  if (!fn) return;
  const hasOwnThis =
    ts.isFunctionDeclaration(fn) ||
    (ts.isFunctionExpression(fn) && !inlineGetsetProperty(t, fn));
  if (hasOwnThis) t.addDiagnostic(node, 'error', FUNCTION_THIS_ERROR);
}

type Method = ts.MethodDeclaration | ts.FunctionDeclaration;

/** The method a function value is, also through a `const`. */
function methodOf(
  t: TransformerDelegate,
  value: ts.Expression,
): Method | undefined {
  const node = withoutOuterWrappers(value);
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return undefined;
  }
  for (const d of resolvedDeclarations(t.ctx.checker, node)) {
    if (ts.isMethodDeclaration(d) || ts.isFunctionDeclaration(d)) {
      return isAmbient(d) ? undefined : d;
    }
    const isConst =
      ts.isVariableDeclaration(d) &&
      ts.isVariableDeclarationList(d.parent) &&
      !!(d.parent.flags & ts.NodeFlags.Const);
    if (isConst && d.initializer) return methodOf(t, d.initializer);
  }
  return undefined;
}

/** An object that has the method: a value for `this`. */
function isThisValue(
  t: TransformerDelegate,
  value: ts.Expression,
  method: Method,
): boolean {
  const { checker } = t.ctx;
  const node = withoutOuterWrappers(value);
  const type = checker.getNonNullableType(checker.getTypeAtLocation(node));
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return false;
  const name = method.name?.getText();
  const member = name === undefined ? undefined : type.getProperty(name);
  return ts.getDeclarations(member).includes(method);
}

/** True for a parameter that is written to take such a value. */
function isMeantFor(
  t: TransformerDelegate,
  param: ts.ParameterDeclaration,
  value: ts.Expression,
): boolean {
  if (!param.type) return false;
  const { checker } = t.ctx;
  const type = checker.getTypeFromTypeNode(param.type);
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return false;
  if (param.dotDotDotToken)
    return !/^(any|unknown)\[\]$/.test(param.type.getText());
  return checker.isTypeAssignableTo(checker.getTypeAtLocation(value), type);
}

/**
 * `f.call(this, x)` and `f.bind(other)`, which JavaScript code has. For `null`
 * see `checkThisArgument` in `library.ts`.
 */
export function checkThisObject(t: TransformerDelegate, call: ts.Node): void {
  if (!ts.isCallExpression(call)) return;
  const callee = call.expression;
  const [value] = call.arguments;
  if (!value || !ts.isPropertyAccessExpression(callee)) return;
  const how = callee.name.text;
  if (how !== 'call' && how !== 'bind') return;
  const method = methodOf(t, callee.expression);
  if (!method || !isThisValue(t, value, method)) return;
  const parameters = parametersOf(method);
  if (parameters.some((p) => isMeantFor(t, p, value))) return;
  const name = method.name?.getText();
  t.addDiagnostic(
    value,
    'warning',
    `\`${how}\` takes no value for \`this\` in Godot, so \`${value.getText()}\` ` +
      `is an argument of \`${name}\`. A method always keeps its object: ` +
      (how === 'call'
        ? 'leave the value out, or call the method on the other object.'
        : 'leave the value out, or write an arrow function that makes the call.'),
  );
}

const EQUALITY = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

/** Report `a.method === b.method`, which JavaScript finds equal. */
export function checkMethodEquality(
  t: TransformerDelegate,
  node: ts.Node,
): void {
  if (!ts.isBinaryExpression(node)) return;
  if (!EQUALITY.has(node.operatorToken.kind)) return;
  const left = withoutOuterWrappers(node.left);
  const right = withoutOuterWrappers(node.right);
  if (
    !ts.isPropertyAccessExpression(left) ||
    !ts.isPropertyAccessExpression(right) ||
    left.name.text !== right.name.text ||
    left.expression.getText() === right.expression.getText()
  ) {
    return;
  }
  const method = methodOf(t, left);
  if (!method || methodOf(t, right) !== method) return;
  t.addDiagnostic(
    node,
    'warning',
    'In Godot, two methods are equal only when their objects are the same; in ' +
      'JavaScript, `a.method === b.method` is true. Compare the objects.',
  );
}
