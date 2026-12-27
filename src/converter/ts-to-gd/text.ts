/**
 * Text of a value: `${x}` and `String(x)`.
 *
 * `str` gives what JavaScript does for text, an `int` and a `bool`. A whole
 * float is `3.0` there, a missing value `<null>` and an endless one `inf`, so
 * what can be one of these takes a function that knows. `str(x)` in the source
 * stays Godot's.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient } from '../common/gd-names.ts';
import { provenKind } from './proven-kind.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { atom, type GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { valueKinds } from './value-kind.ts';
import { declarationsOf } from './value-type.ts';

export const TO_STRING_ERROR =
  'Godot never calls `toString()` for the text of an object. Use a class with ' +
  'a method `_to_string`, which `str()`, `print()` and templates call.';

const FUNCTION_ERROR =
  'This writes the function itself into the text, not what it returns. ' +
  'Call it: `f()`.';

export function emitText(t: TransformerDelegate, node: ts.Expression): string {
  if (ts.isNumericLiteral(node)) return `"${Number(node.text)}"`;
  const type = t.ctx.checker.getTypeAtLocation(withoutOuterWrappers(node));
  const kinds = valueKinds(t, type);
  // `traps/unused.ts` reports a method.
  if (kinds.has('function') && !isMethod(t, node)) {
    t.addDiagnostic(node, 'type-error', FUNCTION_ERROR);
  }
  const value = t.emitExpression(node);
  if (kinds.has('unknown')) return `${textFunction(t, node)}(${value})`;
  // TypeScript has two of them, GDScript one: only the type can tell.
  if (kinds.has('undefined') && !kinds.has('null')) {
    return `${textFunction(t, node)}(${value}, "undefined")`;
  }
  const isPlain =
    !kinds.has('null') &&
    (!kinds.has('number') || provenKind(t, node) === 'int');
  return isPlain ? `str(${value})` : `${textFunction(t, node)}(${value})`;
}

function isMethod(t: TransformerDelegate, node: ts.Expression): boolean {
  const value = withoutOuterWrappers(node);
  return (
    ts.isPropertyAccessExpression(value) &&
    declarationsOf(t, value).some(
      (d) => isAmbient(d) || ts.isMethodDeclaration(d),
    )
  );
}

/**
 * An operand of `+`. Next to a text, JavaScript makes a text of anything, where
 * Godot stops at the two types.
 */
export function emitAddend(
  t: TransformerDelegate,
  node: ts.Expression,
  other: ts.Expression,
): GdExpr {
  return isText(t, other) && !isText(t, node)
    ? atom(emitText(t, node))
    : t.emitGdExpr(node);
}

/** True for a `+` that makes a text of one side. */
export function convertsToText(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): boolean {
  return (
    node.operatorToken.kind === ts.SyntaxKind.PlusToken &&
    isText(t, node.left) !== isText(t, node.right)
  );
}

function isText(t: TransformerDelegate, node: ts.Expression): boolean {
  const kinds = valueKinds(t, t.ctx.checker.getTypeAtLocation(node));
  return [...kinds].every((kind) => kind === 'string' || kind === 'name');
}

/**
 * The text JavaScript has for a value. `num_scientific` gives as many digits as
 * it takes to read the same number again, like JavaScript, and only takes to
 * an exponent sooner.
 */
function textFunction(t: TransformerDelegate, node: ts.Node): string {
  return t.generated.use(t, node, 'text', '_text', (name) => [
    '# The text of a value as JavaScript has it: `2` for `2.0`, `null` for `<null>`.',
    `static func ${name}(value, nothing := "null") -> String:`,
    '\tif value == null:',
    '\t\treturn nothing',
    '\tif not value is float:',
    '\t\treturn str(value)',
    '\tif not is_finite(value):',
    '\t\treturn "NaN" if is_nan(value) else "Infinity" if value > 0 else "-Infinity"',
    '\tvar text := String.num_scientific(value + 0.0).replace("e-0", "e-")',
    '\tvar is_short := absf(value) >= 1e-6 and absf(value) < 1e21',
    '\treturn str(value).trim_suffix(".0") if is_short and "e" in text else text',
  ]);
}
