/**
 * `a?.b.c(d)`: the last `?.` splits the chain into the value in front of it,
 * looked at once, and the rest, which runs only when that is not null. An
 * earlier `?.` is in the front part and does the same there.
 *
 * `!= null` is false for a freed object in Godot, so `?.` skips one, too.
 */
import * as ts from '../../typescript/index.ts';
import { isRepeatable } from './places.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { atom, infix, type GdExpr } from './precedence.ts';
import { append, capture, emitChoice, keep, precedeBlock } from './prelude.ts';
import type { TransformerDelegate } from './transformer-types.ts';

type Link =
  ts.PropertyAccessExpression | ts.ElementAccessExpression | ts.CallExpression;

const isLink = (n: ts.Node): n is Link =>
  ts.isPropertyAccessExpression(n) ||
  ts.isElementAccessExpression(n) ||
  ts.isCallExpression(n);

/** The last `?.` of the chain that ends with `node` and is still to do. */
export function openLink(
  t: TransformerDelegate,
  node: ts.Expression,
): Link | null {
  // `await a?.f()` waits only when there is something to wait for, and GDScript
  // wants the `await` right in front of the call.
  const start = ts.isAwaitExpression(node)
    ? withoutOuterWrappers(node.expression)
    : node;
  for (let n: ts.Node = start; ;) {
    if (ts.isNonNullExpression(n) && n !== start) n = n.expression;
    else if (!isLink(n)) return null;
    else if (n.questionDotToken) return t.emitted.has(n.expression) ? null : n;
    else if (!(n.flags & ts.NodeFlags.OptionalChain)) return null;
    else n = n.expression;
  }
}

function withBase<T>(
  t: TransformerDelegate,
  link: Link,
  emit: (test: GdExpr) => T,
): T {
  const base = link.expression;
  const text = t.emitGdExpr(base);
  const value =
    isRepeatable(t, base) || text.isKept ? text : keep(t, base, text.text);
  t.emitted.set(base, value);
  try {
    return emit(infix('!=', value, atom('null')));
  } finally {
    t.emitted.delete(base);
  }
}

export function emitOptionalChain(
  t: TransformerDelegate,
  node: ts.Expression,
  link: Link,
  otherwise: () => GdExpr = () => atom('null'),
): GdExpr {
  return withBase(t, link, (test) =>
    emitChoice(t, node, test, () => t.emitGdExpr(node), otherwise),
  );
}

/** In a condition: `a != null and a.b`. `testOf` makes the test of `a.b`. */
export function emitChainCondition(
  t: TransformerDelegate,
  node: ts.Expression,
  link: Link,
  testOf: (rest: GdExpr) => GdExpr,
): GdExpr {
  return withBase(t, link, (test) => {
    const [rest, first] = capture(t, () => testOf(t.emitGdExpr(node)));
    if (first.length === 0) return infix('and', test, rest);
    const whenThere = () => {
      append(t, first);
      return rest;
    };
    return emitChoice(t, node, test, whenThere, () => atom('false'));
  });
}

export function discardOptionalChain(
  t: TransformerDelegate,
  node: ts.Expression,
  link: Link,
  discard: () => void,
): void {
  withBase(t, link, (test) => {
    precedeBlock(t, node, `if ${test.text}:`, capture(t, discard)[1]);
  });
}
