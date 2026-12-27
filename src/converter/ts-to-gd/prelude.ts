/**
 * Expressions that need statements in front of them.
 *
 * An emitted expression is text that has not run yet. What it needs done first
 * goes into the current *prelude*, and the emitter writes the prelude out right
 * above the next line. So `return a() ?? b` is `var _a = a()` and then
 * `return _a if _a != null else b`, whoever writes the `return`.
 *
 * Two duties come with it:
 *  - Whoever emits several operands goes through {@link emitOrdered}: a prelude
 *    of a later one runs before the text of the earlier ones.
 *  - Whoever emits an expression that runs conditionally, repeatedly or where
 *    no statement can stand takes its prelude with {@link capture}.
 */
import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { boxedLocal } from './captures.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { isStep } from './place-names.ts';
import {
  conflict,
  effectsOf,
  PURE,
  union,
  writesPlace,
  type Effects,
} from './effects.ts';
import { latePlace } from './places.ts';
import type { Prelude } from './emitter.ts';
import { atom, ternary, type GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { keptCollection } from './typed-collection.ts';

/** Run `emit` and take the statements it needs, instead of leaving them. */
export function capture<T>(
  t: TransformerDelegate,
  emit: () => T,
): [T, Prelude] {
  return t.emitter.capture(emit);
}

/** Add a line in front of the expression being emitted. */
export function precede(
  t: TransformerDelegate,
  node: ts.Node,
  text: string,
): void {
  const { line, col } = t.getLineAndCol(node);
  t.emitter.precede({ text, line, col });
}

/** Add `header` with an indented body. An empty body gets `pass`. */
export function precedeBlock(
  t: TransformerDelegate,
  node: ts.Node,
  header: string,
  body: Prelude,
): void {
  precede(t, node, header);
  t.emitter.precede({ indent: 1 });
  if (body.length === 0) precede(t, node, 'pass');
  append(t, body);
  t.emitter.precede({ indent: -1 });
}

export function append(t: TransformerDelegate, prelude: Prelude): void {
  for (const item of prelude) t.emitter.precede(item);
}

/** Keep a value in a variable of its own, and give back the variable. */
export function keep(
  t: TransformerDelegate,
  node: ts.Expression,
  value: string | null,
): GdExpr {
  const name = t.newLocal(node);
  const text = value === null ? '' : ` = ${keptCollection(t, node, value)}`;
  precede(t, node, `var ${name}${text}`);
  return { ...atom(name), isKept: true };
}

export interface Operand {
  node: ts.Expression;
  /** `t.emitGdExpr(node)` unless given. */
  emit?: () => GdExpr;
  /** GDScript runs it after the operands that follow (`a[HERE] = v`). */
  runsLast?: boolean;
  /** Something around it reads it in its turn (`str(HERE)`). */
  isEager?: boolean;
}

/**
 * Emit operands that TypeScript evaluates from left to right, so that GDScript
 * does the same. An operand is kept in a variable when something that now runs
 * before its text, or before its text is read, could tell the difference.
 */
export function emitOrdered(
  t: TransformerDelegate,
  operands: readonly Operand[],
): GdExpr[] {
  const parts = operands.map((o) =>
    capture(t, o.emit ?? (() => t.emitGdExpr(o.node))),
  );
  const kept = new Set<number>();
  let hoisted: Effects = PURE; // runs in front of the statement
  let inline: Effects = PURE; // stays in it, to the right
  for (let i = operands.length - 1; i >= 0; i--) {
    const { node, runsLast, isEager } = operands[i]!;
    const isDone = !!parts[i]![0].isKept;
    const own = isDone ? PURE : effectsOf(t, node);
    const late =
      isDone || isEager ? null : latePlace(t, node, parts[i]![0].text);
    if (
      conflict(own, hoisted) ||
      (runsLast
        ? conflict(own, inline)
        : late !== null && writesPlace(inline, late))
    ) {
      kept.add(i);
      hoisted = union(hoisted, own);
    } else {
      inline = union(inline, own);
    }
    if (parts[i]![1].length > 0) hoisted = union(hoisted, effectsOf(t, node));
  }
  return parts.map(([value, prelude], i) => {
    append(t, prelude);
    return kept.has(i) ? keep(t, operands[i]!.node, value.text) : value;
  });
}

/** `whenTrue if test else whenFalse`, as an `if` where a side needs one. */
export function emitChoice(
  t: TransformerDelegate,
  node: ts.Expression,
  test: GdExpr,
  whenTrue: () => GdExpr,
  whenFalse: () => GdExpr,
): GdExpr {
  const [yes, yesFirst] = capture(t, whenTrue);
  const [no, noFirst] = capture(t, whenFalse);
  if (yesFirst.length + noFirst.length === 0) return ternary(test, yes, no);
  const result = keep(t, node, null);
  const assign = (value: GdExpr, first: Prelude) =>
    capture(t, () => {
      append(t, first);
      precede(t, node, `${result.text} = ${value.text}`);
    })[1];
  precedeBlock(t, node, `if ${test.text}:`, assign(yes, yesFirst));
  precedeBlock(t, node, 'else:', assign(no, noFirst));
  return result;
}

/** Report `n++` in there: the lambda has a copy of the local `n`. */
function reportLostWrites(
  t: TransformerDelegate,
  node: ts.Node,
  whole: ts.Node,
): void {
  // One in the source is reported, or shares its variables, by itself.
  if (ts.isFunctionLike(node)) return;
  const target = isStep(node)
    ? node.operand
    : ts.isBinaryExpression(node) &&
        isAssignmentOperator(node.operatorToken.kind)
      ? node.left
      : null;
  const name = target && withoutOuterWrappers(target);
  if (name && ts.isIdentifier(name) && !boxedLocal(t, name)) {
    const isLocal = resolvedDeclarations(t.ctx.checker, name).some(
      (d) =>
        !!ts.findAncestor(d.parent, ts.isFunctionLike) &&
        !(d.pos >= whole.pos && d.end <= whole.end),
    );
    if (isLocal) {
      t.addDiagnostic(
        node,
        'error',
        `\`${name.text}\` can't be changed here: GDScript has no place for the ` +
          'line that does it, and a function would change a copy. Change it in ' +
          'a line of its own.',
      );
    }
  }
  node.forEachChild((child) => reportLostWrites(t, child, whole));
}

/**
 * An expression where no statement can stand in front: the initializer of a
 * field, the default of a parameter, a guard. What it needs goes into a lambda
 * that is called in place, which is slow but runs once.
 */
export function emitClosed(
  t: TransformerDelegate,
  node: ts.Expression,
  emit?: () => GdExpr,
  parts: readonly ts.Expression[] = [node],
): string {
  const [value, prelude] = capture(t, emit ?? (() => t.emitGdExpr(node)));
  if (prelude.length === 0) return value.text;
  for (const part of parts) reportLostWrites(t, part, part);
  // The field or parameter can't type a literal through the lambda.
  const result = emit ? value.text : keptCollection(t, node, value.text);
  const { line, col } = t.getLineAndCol(node);
  const body = t.emitter.reserveBlock(() => {
    append(t, prelude);
    t.emitter.writeLine(`return ${result}`, line, col);
  });
  // A lambda that waits has to be waited for.
  const waits = [
    value.text,
    ...prelude.map((p) => ('text' in p ? p.text : '')),
  ];
  const isWaiting = waits.some((text) => /\bawait /.test(text));
  return `${isWaiting ? '(await ' : ''}(func():${body}).call()${isWaiting ? ')' : ''}`;
}
