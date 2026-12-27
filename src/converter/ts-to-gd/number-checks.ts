/** Reports a fraction that an `int` cuts off without a word. */

import * as ts from '../../typescript/index.ts';
import { isAmbient } from '../common/gd-names.ts';
import { numberName } from '../common/number-type.ts';
import { declaredKind } from './called-kind.ts';
import {
  isBitwise,
  isNumber,
  numberKind,
  type NumberKind,
} from './number-kind.ts';
import { goesIntoInt, isIntCast, isIntSum, isScaled } from './number-place.ts';
import {
  operatorOfAssignment,
  storesRight,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { writesTo } from './number-variable.ts';
import { declarationsOf, destinationOf } from './value-type.ts';

const DROPPED =
  'This may have a fraction, and an `int` drops it. Write `int(x)` to cut it ' +
  'off or `roundi(x)` to round it, or make the target a `float`.';

const INDEX =
  'This index may have a fraction, which Godot drops. Write `int(x)` or ' +
  '`floori(x)`.';

/** A number that goes into an `int`, where TypeScript would keep its fraction. */
export function checkFraction(
  t: TransformerDelegate,
  node: ts.Expression,
): void {
  if (ts.isConditionalExpression(node) || withoutOuterWrappers(node) !== node) {
    return;
  }
  if (!isNumber(t, node) || !mayHaveFraction(t, node)) return;
  const { parent, value } = destinationOf(node)!;
  if (!goesIntoInt(t, node) && !isIntByName(t, parent, value)) return;
  if (ts.isPrefixUnaryExpression(parent)) return;
  if (ts.isBinaryExpression(parent) && isBitwise(parent.operatorToken.kind)) {
    return;
  }
  if (ts.isCallExpression(parent) && isIntCast(t, parent)) return;
  const isIndex = ts.isElementAccessExpression(parent);
  t.addDiagnostic(node, 'warning', isIndex ? INDEX : DROPPED);
}

/** `const percent: int = hp / max * 100`: 0 where TypeScript gives 40. */
export function checkEarlyCut(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): void {
  if (node.operatorToken.kind !== ts.SyntaxKind.SlashToken) return;
  if (!isScaled(t, node) || !isIntSum(t, node)) return;
  const [left, right] = [node.left.getText(), node.right.getText()];
  t.addDiagnostic(
    node,
    'warning',
    `This goes into an \`int\`, so the fraction of \`${left} / ${right}\` is ` +
      'dropped before the rest is computed. Write ' +
      `\`float(${left}) / ${right}\` to keep it until the end, or ` +
      `\`int(${left} / ${right})\` if that is meant.`,
  );
}

/** Calls that name a method or a signal in a string, and its first argument. */
const BY_NAME = new Map([
  ['call', 1],
  ['call_deferred', 1],
  ['emit_signal', 1],
  ['rpc', 1],
  ['rpc_id', 2],
]);

/** `this.rpc('hit', 2.5)`, where `hit` takes an `int`. */
function isIntByName(
  t: TransformerDelegate,
  call: ts.Node,
  value: ts.Expression,
): boolean {
  if (
    !ts.isCallExpression(call) ||
    !ts.isPropertyAccessExpression(call.expression)
  ) {
    return false;
  }
  const first = BY_NAME.get(call.expression.name.text);
  const name = first && call.arguments[first - 1];
  if (!name || !ts.isStringLiteralLikeNode(name)) return false;
  const { checker } = t.ctx;
  const receiver = checker.getNonNullableType(
    checker.getTypeAtLocation(call.expression.expression),
  );
  const member = receiver.getProperty(name.text);
  if (!member) return false;
  const type = checker.getTypeOfSymbolAtLocation(member, call);
  const index = ts.indexInList(call.arguments, value) - first;
  const parameter = ts.getCallSignatures(type)[0]?.getParameters()[index];
  if (parameter) return kindOfParameter(t, parameter, call) === 'int';
  // `hit = gd.signal<[amount: int]>()`
  const [list] = type.isTypeReference() ? checker.getTypeArguments(type) : [];
  const passed =
    list?.isTypeReference() && checker.getTypeArguments(list)[index];
  return !!passed && numberName(passed) === 'int';
}

/** `hp -= 12.5`, `hp *= 1.5` for an `int`. */
export function checkCompoundFraction(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): void {
  const op = operatorOfAssignment(node.operatorToken.kind);
  if (op === null || isBitwise(op)) return;
  if (!isNumber(t, node.right) || !mayHaveFraction(t, node.right)) return;
  if (declaredKind(t, node.left) !== 'int') return;
  t.addDiagnostic(
    node,
    'warning',
    `The result may have a fraction, and \`${node.left.getText()}\` is an ` +
      '`int`, which drops it. Write `int(x)` or `roundi(x)` around the ' +
      'number, or make the target a `float`.',
  );
}

/**
 * A function that takes an `int` where its caller passes a float: `(x: int) =>
 * …` as a `(x: float) => void`. The hint of the parameter cuts it off.
 */
export function checkFractionParameters(
  t: TransformerDelegate,
  node: ts.Expression,
  type: ts.Type,
  expected: ts.Type,
): void {
  const parameters = (of: ts.Type) => {
    const signatures = ts.getCallSignatures(
      t.ctx.checker.getNonNullableType(of),
    );
    return signatures.length === 1 ? signatures[0]!.getParameters() : [];
  };
  const passed = parameters(expected);
  parameters(type).forEach((taken, i) => {
    const from = passed[i];
    if (!from || kindOfParameter(t, taken, node) !== 'int') return;
    if (kindOfParameter(t, from, node) !== 'float') return;
    t.addDiagnostic(
      node,
      'warning',
      `What is passed as \`${taken.name}\` may have a fraction, and an \`int\` ` +
        'drops it. Make the parameter a `float`.',
    );
  });
}

function kindOfParameter(
  t: TransformerDelegate,
  parameter: ts.Symbol,
  node: ts.Node,
): NumberKind | null {
  const d = ts.getValueDeclaration(parameter);
  if (!d || !ts.isParameterDeclaration(d) || d.dotDotDotToken) return null;
  if (d.type?.kind === ts.SyntaxKind.NumberKeyword) return 'float';
  const name = numberName(
    t.ctx.checker.getTypeOfSymbolAtLocation(parameter, node),
  );
  return name === 'number' ? null : name;
}

/** Global functions whose float has no fraction. Nothing in the engine's docs says it in a form to read. */
const WHOLE_RESULT = new Set([
  'ceil',
  'ceilf',
  'floor',
  'floorf',
  'round',
  'roundf',
  'sign',
  'signf',
]);

/** True for a number that is a float, or called one, and not surely whole. */
function mayHaveFraction(t: TransformerDelegate, expr: ts.Expression): boolean {
  const node = withoutOuterWrappers(expr);
  const kind = numberKind(t, node) ?? declaredKind(t, node);
  return kind === 'float' && !isWhole(t, node);
}

function isWhole(t: TransformerDelegate, expr: ts.Expression): boolean {
  const node = withoutOuterWrappers(expr);
  if (numberKind(t, node) === 'int') return true;
  if (ts.isNumericLiteral(node)) {
    return Number.isInteger(Number(node.getText().replaceAll('_', '')));
  }
  if (ts.isPrefixUnaryExpression(node)) return isWhole(t, node.operand);
  if (ts.isConditionalExpression(node)) {
    return isWhole(t, node.whenTrue) && isWhole(t, node.whenFalse);
  }
  if (ts.isBinaryExpression(node)) {
    switch (node.operatorToken.kind) {
      case ts.SyntaxKind.PlusToken:
      case ts.SyntaxKind.MinusToken:
      case ts.SyntaxKind.AsteriskToken:
      case ts.SyntaxKind.PercentToken:
        return isWhole(t, node.left) && isWhole(t, node.right);
      default:
        return false;
    }
  }
  if (ts.isCallExpression(node)) {
    return (
      ts.isIdentifier(node.expression) &&
      WHOLE_RESULT.has(node.expression.text) &&
      declarationsOf(t, node.expression).every(isAmbient)
    );
  }
  return ts.isIdentifier(node) && isWholeVariable(t, node);
}

/** Taken for whole while its own values are looked at: `i = i + 1`. */
const assumed = new Set<ts.Node>();

/** `let i: number = 0` that only takes whole steps. */
function isWholeVariable(t: TransformerDelegate, name: ts.Identifier): boolean {
  const [d] = declarationsOf(t, name);
  if (!d || !ts.isVariableDeclaration(d) || !d.initializer) return false;
  if (d.getSourceFile() !== name.getSourceFile()) return false;
  if (assumed.has(d)) return true;
  assumed.add(d);
  try {
    return (
      isWhole(t, d.initializer) &&
      writesTo(t, d).every(
        (write) => !ts.isBinaryExpression(write) || isWholeWrite(t, write),
      )
    );
  } finally {
    assumed.delete(d);
  }
}

function isWholeWrite(
  t: TransformerDelegate,
  { operatorToken, right }: ts.BinaryExpression,
): boolean {
  const op = operatorOfAssignment(operatorToken.kind);
  if (op !== null && isBitwise(op)) return true;
  const keepsWhole =
    op === null
      ? storesRight(operatorToken.kind)
      : op === ts.SyntaxKind.PlusToken ||
        op === ts.SyntaxKind.MinusToken ||
        op === ts.SyntaxKind.AsteriskToken ||
        op === ts.SyntaxKind.PercentToken;
  return keepsWhole && isWhole(t, right);
}
