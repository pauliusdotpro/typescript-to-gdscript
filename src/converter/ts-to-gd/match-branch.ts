import * as ts from '../../typescript/index.ts';
import { effectiveNode } from './effective-parent.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** `(x) => ({ match: …, do: … })` in the list of a `gd.match`. */
export function isMatchCase(t: TransformerDelegate, node: ts.Node): boolean {
  const list = effectiveNode(node).parent;
  if (!list || !ts.isArrayLiteralExpression(list)) return false;
  const call = list.parent;
  return (
    ts.isCallExpression(call) &&
    call.arguments[1] === list &&
    t.isGdHelperCall(call, 'match')
  );
}

/**
 * True for a function that is only the form of a `gd.match`: the one around a
 * case, for its bindings, and the one in `do`. Both go out in place, as a branch
 * of the `match`, so they capture nothing.
 */
export function isMatchBranch(t: TransformerDelegate, fn: ts.Node): boolean {
  if (isMatchCase(t, fn)) return true;
  const member = ts.isMethodDeclaration(fn) ? fn : effectiveNode(fn).parent;
  if (
    !ts.isMethodDeclaration(member) &&
    !(ts.isPropertyAssignment(member) && ts.isArrowFunction(fn))
  ) {
    return false;
  }
  if (member.name.getText() !== 'do') return false;
  const literal = member.parent;
  if (isMatchCase(t, literal)) return true;
  const around = effectiveNode(literal).parent;
  return ts.isArrowFunction(around) && isMatchCase(t, around);
}
