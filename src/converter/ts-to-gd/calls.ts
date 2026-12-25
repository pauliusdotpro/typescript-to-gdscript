import * as ts from '../../typescript/index.ts';
import { isUserDeclared, resolvedDeclarations } from '../common/gd-names.ts';
import { emitOwnField } from './accessor-field.ts';
import { isCallableMemberCall, isCallableValueCall } from './callable-call.ts';
import { emitDictionaryKey, takesDictionaryKey } from './dictionary-keys.ts';
import { tryEmitGdAs, tryEmitGdIs, tryEmitGdOrNull } from './gd-cast.ts';
import {
  tryEmitGdDict,
  tryEmitGdEvalValue,
  tryEmitGdOps,
  tryEmitGdUnspellableGlobal,
} from './gd-helpers.ts';
import { joinList } from './inline-comments.ts';
import { isStaticContext, resolveOwnClassRef } from './own-class-ref.ts';
import { checkUndefinedArguments } from './parameters.ts';
import { receiver, type GdExpr } from './precedence.ts';
import { checkPromiseUsedAsValue } from './promises.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { isEmptyTypedDictionary } from './typed-dictionary.ts';

export function emitCallExpression(
  t: TransformerDelegate,
  node: ts.CallExpression,
): GdExpr | string {
  // Optional chaining on calls (?.) -> not supported
  if (node.questionDotToken) {
    t.addDiagnostic(
      node,
      'error',
      'Optional chaining (`?.`) is not supported in GDScript',
    );
  }

  checkPromiseUsedAsValue(t, node);

  checkUndefinedArguments(t, node);

  // A literal takes the element types of its place, a constructor call doesn't.
  if (isEmptyTypedDictionary(t, node)) return '{}';

  // The `gd.*` helpers re-emit their operands from the AST and return a
  // string of their own, so they have to be tried BEFORE the arguments
  // are emitted here. Emitting an argument twice is not merely wasted
  // work: a block lambda reserves a body block on the emitter each
  // time, and the copy that never reaches `writeLine` is a body that
  // silently goes nowhere.
  if (ts.isPropertyAccessExpression(node.expression)) {
    const obj = node.expression.expression;
    const method = node.expression.name.text;
    const gdResult =
      // gd.as(value, Type)
      tryEmitGdAs(t, node, obj, method) ??
      // gd.is(value, Type) -> value is Type
      tryEmitGdIs(t, node, obj, method) ??
      // gd.typeof(value) -> typeof(value)
      tryEmitGdUnspellableGlobal(t, node, obj, method) ??
      // gd.orNull(value) -> value
      tryEmitGdOrNull(t, node, obj, method) ??
      // gd.dict([[key, value], ...]) -> {key: value, ...}
      tryEmitGdDict(t, node, obj, method) ??
      // gd.ops.add/sub/mul/div/eq/ne/gt/gte/lt/lte/plus/minus -> operator
      tryEmitGdOps(t, node, obj, method) ??
      // gd.eval('code') -> code
      tryEmitGdEvalValue(t, node);
    if (gdResult !== null) return gdResult;
  }

  const keyed = takesDictionaryKey(t, node)
    ? t.ctx.checker.getTypeAtLocation(node.expression.expression)
    : undefined;
  const args = joinList(
    t,
    node.arguments,
    node.arguments.map((a, i) =>
      keyed && i === 0
        ? emitDictionaryKey(t, a, keyed).text
        : t.emitExpression(a),
    ),
    node.end - 1,
  );

  if (ts.isPropertyAccessExpression(node.expression)) {
    const obj = node.expression.expression;
    const method = node.expression.name.text;

    const ownField = emitOwnField(t, node.expression);
    if (ownField !== null) return `${ownField}.call(${args})`;

    // Handle self.method() / self.property() calls
    if (isSelfExpression(obj) && !isStaticContext(obj)) {
      return isCallableMemberCall(t, node.expression)
        ? `self.${method}.call(${args})`
        : `self.${method}(${args})`;
    }

    // Own-class calls that can't route through `self`: `ClassName.m()`
    // anywhere, and `this.m()` inside a `static` member. Handled here
    // rather than through the generic callee path so a field holding a
    // Callable still gets its `.call()`.
    const ownRef = resolveOwnClassRef(obj, method, t.currentClassName);
    if (ownRef.kind !== 'fallthrough') {
      if (ownRef.kind === 'unsupported') {
        t.addDiagnostic(node, 'error', ownRef.reason);
      }
      const prefix = ownRef.kind === 'prefix' ? ownRef.text : '';
      return isCallableMemberCall(t, node.expression)
        ? `${prefix}${method}.call(${args})`
        : `${prefix}${method}(${args})`;
    }
  }

  if (isStringCastOfOther(t, node)) return `str(${args})`;

  const callee = receiver(t.emitGdExpr(node.expression));

  // A Callable VALUE is invoked through `.call()`, whatever expression
  // produced it — a local, a parameter, a field on another object, the
  // result of a call, an array element, a lambda written in place.
  if (isCallableValueCall(t, node.expression)) {
    return `${callee}.call(${args})`;
  }

  return `${callee}(${args})`;
}

/**
 * `String(x)` of something that is no string. GDScript's `String()` only
 * converts between its string types, `str()` is what turns a number or
 * anything else into text.
 */
function isStringCastOfOther(
  t: TransformerDelegate,
  node: ts.CallExpression,
): boolean {
  const [arg] = node.arguments;
  const callee = node.expression;
  if (!arg || !ts.isIdentifier(callee) || callee.text !== 'String') {
    return false;
  }
  const { checker } = t.ctx;
  return (
    !isUserDeclared(resolvedDeclarations(checker, callee)) &&
    !(checker.getTypeAtLocation(arg).flags & ts.TypeFlags.StringLike)
  );
}

/** Check if an expression evaluates to `self` (i.e., is `this`) */
function isSelfExpression(node: ts.Expression): boolean {
  return node.kind === ts.SyntaxKind.ThisKeyword;
}
