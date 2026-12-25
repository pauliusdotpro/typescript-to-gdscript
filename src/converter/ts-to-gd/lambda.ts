import * as ts from '../../typescript/index.ts';
import { tsTypeNodeToGdType } from '../common/index.ts';
import { emitFunctionEnd, writtenReturn } from './function-end.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { opaque, type GdExpr } from './precedence.ts';
import { isVoidExpression } from './void-value.ts';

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
  const params = t.emitParameters(node.parameters);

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
  } else if (isVoidExpression(t, node.body)) {
    // The lambda ends with its one expression either way, and GDScript
    // refuses to take the value of a call that returns nothing.
    lambda = `${header} ${t.emitExpression(node.body)}`;
  } else {
    lambda = `${header} return ${t.emitExpression(node.body)}`;
  }

  // The body runs to the end of the expression: `func(): f() if c else g` is
  // one lambda whose body is the conditional. So it is the loosest there is.
  return opaque(lambda);
}
