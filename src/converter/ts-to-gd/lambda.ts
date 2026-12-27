import * as ts from '../../typescript/index.ts';
import { tsTypeNodeToGdType } from '../common/index.ts';
import { emitParameterBoxes } from './capture-boxes.ts';
import { isBoxed } from './captures.ts';
import { emitFunctionEnd, writtenReturn } from './function-end.ts';
import { emitObjectHolder, holdsItsObject } from './lifetime.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { discard } from './discard.ts';
import type { Prelude } from './emitter.ts';
import { isControlOperator } from './operands.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { openLink } from './optional-chain.ts';
import { isStep } from './place-names.ts';
import { append, capture } from './prelude.ts';
import { opaque, type GdExpr } from './precedence.ts';
import { withRecursiveParameters } from './recursion.ts';
import { isVoidExpression } from './void-value.ts';

/**
 * `() => (this.n = 1)` or `() => this.target?.hit()` as a callback that gives
 * nothing: there it is a statement.
 */
function isStatement(
  t: TransformerDelegate,
  node: ts.Expression,
  value: ts.Expression,
): boolean {
  const body = withoutOuterWrappers(value);
  const isDone =
    isStep(body) ||
    ts.isDeleteExpression(body) ||
    (ts.isBinaryExpression(body) &&
      isControlOperator(body.operatorToken.kind)) ||
    openLink(t, body) !== null;
  if (!isDone) return false;
  const type = t.ctx.checker.getContextualType(node);
  const [signature] = type ? ts.getCallSignatures(type) : [];
  return (
    !!signature &&
    !!(
      t.ctx.checker.getReturnTypeOfSignature(signature).flags &
      ts.TypeFlags.Void
    )
  );
}

function inlineOrBlock(t: TransformerDelegate, lines: Prelude): string {
  const [only] = lines;
  if (!only) return ' pass';
  if (lines.length === 1 && 'text' in only) return ` ${only.text}`;
  return t.emitter.reserveBlock(() => {
    append(t, lines);
    t.emitter.flushPrelude();
  });
}

export const GENERATOR_ERROR =
  'Generators are not supported in GDScript; return an array, or use a ' +
  'signal or a coroutine';

/**
 * Arrow function / function expression -> GDScript lambda.
 *
 * A block body is one expression that needs LINES, which an emitter
 * building a string cannot write. It is handed to the emitter as a
 * reserved block instead: `reserveBlock` takes the thunk and returns a
 * marker to leave in the string, and `writeLine` expands it once the
 * line it belongs to is written. That is what lets a lambda carry a
 * body in EVERY position — before, the body was written by whoever
 * emitted the line, which only two callers knew to do, and the rest
 * silently dropped it.
 */
export function emitLambda(
  t: TransformerDelegate,
  node: ts.ArrowFunction | ts.FunctionExpression,
): GdExpr {
  if (node.asteriskToken) {
    t.addDiagnostic(node.asteriskToken, 'error', GENERATOR_ERROR);
  }
  const params = withRecursiveParameters(
    t,
    node,
    t.emitParameters(node.parameters),
  );

  // Return type
  const returnType = tsTypeNodeToGdType(
    node.type,
    t.ctx.checker,
    t.currentClassName,
    t.ctx.registry,
  );
  const returnAnnotation = returnType ? ` -> ${returnType}` : '';
  const header = `func(${params})${returnAnnotation}:`;

  let lambda: string;
  if (ts.isBlock(node.body)) {
    // `visitBlock` falls back to `pass` for a body that emits nothing,
    // so an empty block needs no separate case.
    const body = node.body;
    lambda =
      header +
      t.emitter.reserveBlock(() => {
        t.visitBlock(body);
        emitFunctionEnd(t, body, writtenReturn(t, node), returnType);
      });
  } else if (
    holdsItsObject(t, node) ||
    node.parameters.some((p) => isBoxed(t, p.name))
  ) {
    const { body } = node;
    lambda =
      header +
      t.emitter.reserveBlock(() => {
        emitObjectHolder(t, node);
        emitParameterBoxes(t, node);
        if (isVoidExpression(t, body) || isStatement(t, node, body)) {
          discard(t, body);
          t.emitter.flushPrelude();
          return;
        }
        const { line, col } = t.getLineAndCol(body);
        t.emitter.writeLine(`return ${t.emitExpression(body)}`, line, col);
      });
  } else if (
    isVoidExpression(t, node.body) ||
    isStatement(t, node, node.body)
  ) {
    // The lambda ends with its one expression either way, and GDScript
    // refuses to take the value of a call that returns nothing.
    const body = node.body;
    const [, lines] = capture(t, () => discard(t, body));
    lambda = header + inlineOrBlock(t, lines);
  } else {
    const body = node.body;
    const [value, lines] = capture(t, () => t.emitExpression(body));
    if (lines.length === 0) lambda = `${header} return ${value}`;
    else {
      lambda =
        header +
        inlineOrBlock(t, [
          ...lines,
          { text: `return ${value}`, ...t.getLineAndCol(body) },
        ]);
    }
  }

  // The body runs to the end of the expression: `func(): f() if c else g` is
  // one lambda whose body is the conditional. So it is the loosest there is.
  return opaque(lambda);
}
