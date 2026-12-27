/**
 * `if list:` for GD-to-TS post-processing.
 *
 * An empty array or dictionary and a zero vector are false in GDScript and true
 * in TypeScript. So a condition that is one of these says what it looked for:
 * `if (!list.is_empty())`, `if (offset !== Vector2.ZERO)`. `x != null` of what may
 * be `undefined` keeps its two characters: `!==` tells the two apart.
 */

import * as ts from '../../../typescript/index.ts';
import type { GodotClassRegistry } from '../../../typings/godot-registry.ts';
import { declaredMembers } from '../../ts-to-gd/truthiness.ts';
import type { SourceFix } from '../ts-helpers.ts';
import { asReceiver, builtinTypeName } from './container-ops.ts';

/** How to say that a value of a type is not the empty one, or is. */
function testFor(
  type: string,
  registry: GodotClassRegistry,
): ((value: string, receiver: string, isEmpty: boolean) => string) | null {
  if (/Array$|^Dictionary$|^NodePath$/.test(type)) {
    return (_, receiver, isEmpty) =>
      `${isEmpty ? '' : '!'}${receiver}.is_empty()`;
  }
  if (type === 'RID') {
    return (_, receiver, isEmpty) =>
      `${isEmpty ? '!' : ''}${receiver}.is_valid()`;
  }
  // Every one of these is true in both languages, or has the same `false`.
  if (/^(String|StringName|Callable|Signal|int|float|bool)$/.test(type)) {
    return null;
  }
  const zero = registry.getClass(type)?.constants.includes('ZERO')
    ? `${type}.ZERO`
    : `${type}()`;
  return (value, _, isEmpty) => `${value} ${isEmpty ? '===' : '!=='} ${zero}`;
}

const isLogical = (n: ts.Node): n is ts.BinaryExpression =>
  ts.isBinaryExpression(n) &&
  (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
    n.operatorToken.kind === ts.SyntaxKind.BarBarToken);

const isNot = (n: ts.Node): n is ts.PrefixUnaryExpression =>
  ts.isPrefixUnaryExpression(n) &&
  n.operator === ts.SyntaxKind.ExclamationToken;

/** The expression a statement or operator only asks whether it is true. */
function conditionOf(node: ts.Node): ts.Expression | undefined {
  if (ts.isIfStatement(node) || ts.isWhileStatement(node)) {
    return node.expression;
  }
  if (ts.isForStatement(node) || ts.isConditionalExpression(node)) {
    return node.condition;
  }
  if (isNot(node)) return node.operand;
  // `x and y` as a value.
  if (
    ts.isCallExpression(node) &&
    node.expression.getText() === 'bool' &&
    node.arguments[0] &&
    isLogical(node.arguments[0])
  ) {
    return node.arguments[0];
  }
  return undefined;
}

/** Whether nothing next to a condition could take a part of it. */
const isAlone = (node: ts.Node): boolean =>
  ts.isParenthesizedExpression(node.parent) ||
  (conditionOf(node.parent) === node && !isNot(node.parent));

/** `d[k] === null`: a missing key is `undefined` in TypeScript. */
function looseComparison(
  node: ts.Node,
  checker: ts.TypeChecker,
): SourceFix | null {
  if (
    !ts.isBinaryExpression(node) ||
    node.right.kind !== ts.SyntaxKind.NullKeyword
  ) {
    return null;
  }
  const operator = node.operatorToken;
  const isEqual = operator.kind === ts.SyntaxKind.EqualsEqualsEqualsToken;
  if (
    !isEqual &&
    operator.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken
  ) {
    return null;
  }
  const type = checker.getTypeAtLocation(node.left);
  const mayBeMissing =
    type.isUnionType() &&
    type.getTypes().some((m) => m.flags & ts.TypeFlags.Undefined);
  return mayBeMissing
    ? {
        start: operator.getStart(),
        end: operator.getEnd(),
        replacement: isEqual ? '==' : '!=',
      }
    : null;
}

export function collectTruthinessFixes(
  program: ts.Program,
  filePaths: Set<string>,
  registry: GodotClassRegistry,
): Map<string, SourceFix[]> {
  const checker = ts.getTypeChecker(program);
  const found = new Map<string, SourceFix[]>();

  const fixOf = (condition: ts.Expression): SourceFix | null => {
    const type = builtinTypeName(condition, checker, registry);
    const test = type && testFor(type, registry);
    if (!test) return null;
    const value = condition.getText();
    const isNegated = isNot(condition.parent);
    const target = isNegated ? condition.parent : condition;
    const range = { start: target.getStart(), end: target.getEnd() };
    const receiver = asReceiver(condition);
    const given = checker.getTypeAtLocation(condition);
    const nullish = [
      ...(given.isUnionType() ? given.getTypes() : []),
      ...declaredMembers(checker, condition),
    ].filter((m) => m.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined));
    const own = test(value, receiver, isNegated);
    if (nullish.length === 0) {
      const isFree = isAlone(target) || isLogical(target.parent);
      const isCall = own.endsWith('()') && !own.includes(' ');
      return { ...range, replacement: isFree || isCall ? own : `(${own})` };
    }
    // `null` is false as well.
    if (!/^[\w.]+$/.test(value)) return null;
    const isMaybe = nullish.some((m) => m.flags & ts.TypeFlags.Undefined);
    const equal = `${isNegated ? '=' : '!'}=${isMaybe ? '' : '='}`;
    const both = `${value} ${equal} null ${isNegated ? '||' : '&&'} ${own}`;
    return { ...range, replacement: isAlone(target) ? both : `(${both})` };
  };

  for (const path of filePaths) {
    const file = program.getSourceFile(path);
    if (!file) continue;
    const fixes: SourceFix[] = [];
    const check = (condition: ts.Expression): void => {
      let inner = condition;
      while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
      if (isLogical(inner)) {
        check(inner.left);
        check(inner.right);
        return;
      }
      const fix = isNot(inner) ? null : fixOf(inner);
      if (fix) fixes.push(fix);
    };
    const visit = (node: ts.Node): void => {
      const condition = conditionOf(node);
      if (condition) check(condition);
      const comparison = looseComparison(node, checker);
      if (comparison) fixes.push(comparison);
      node.forEachChild(visit);
    };
    visit(file);
    // An `!` in a condition comes up twice.
    const starts = new Set<number>();
    const once = fixes.filter((f) => {
      if (starts.has(f.start)) return false;
      starts.add(f.start);
      return true;
    });
    if (once.length > 0) found.set(path, once);
  }
  return found;
}
