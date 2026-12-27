/**
 * Functions that use the variable they are in: `const fact = (n) => … fact(n - 1)`,
 * or two that call each other. A lambda can't copy what isn't there yet, and one
 * in a box that it uses itself would keep itself alive forever. So such a function
 * gets itself as an argument, see `recursion.ts`.
 */

import * as ts from '../../typescript/index.ts';
import {
  isWholeStatement,
  lambdaIn,
  shareLoop,
  type Lambda,
  type Local,
} from './captures.ts';

/** A function that stays in its variable from `site` on. */
export interface RecursiveFunction {
  readonly local: Local;
  readonly lambda: Lambda;
  /** The declaration, or the only assignment. */
  readonly site: ts.VariableDeclaration | ts.BinaryExpression;
}

/** Functions that call each other, in the order of the source. */
export interface RecursiveGroup {
  readonly members: readonly RecursiveFunction[];
  isInside(node: ts.Node): boolean;
}

function finalFunction(local: Local): RecursiveFunction | null {
  const { decl, references } = local;
  if (!ts.isVariableDeclaration(decl) || local.isGiven) return null;
  const writes = references.filter((r) => r.write?.through.length === 0);
  if (writes.length === 0) {
    const lambda = lambdaIn(decl.initializer);
    return lambda && { local, lambda, site: decl };
  }
  const { write, lambdas } = writes[0]!;
  const site = write!.node;
  if (writes.length > 1 || lambdas.length > 0) return null;
  if (
    !ts.isBinaryExpression(site) ||
    site.operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
    !isWholeStatement(site) ||
    shareLoop(decl, site, site)
  ) {
    return null;
  }
  const lambda = lambdaIn(site.right);
  return lambda && { local, lambda, site };
}

const isIn = (node: ts.Node, outer: ts.Node) =>
  node.pos >= outer.pos && node.end <= outer.end;

/** The statement list a function is made in. */
const listOf = (fn: RecursiveFunction) =>
  ts.findAncestor(fn.site, (n) => ts.isBlock(n) || ts.isCaseOrDefaultClause(n));

export function findRecursion(
  locals: readonly Local[],
): Map<Local, RecursiveGroup> {
  const functions = locals.map(finalFunction).filter((f) => f !== null);
  const uses = (user: RecursiveFunction, used: RecursiveFunction) =>
    !isIn(used.local.decl, user.lambda) &&
    used.local.references.some((r) => isIn(r.node, user.lambda));
  const reaches = (from: RecursiveFunction, to: RecursiveFunction) => {
    const seen = new Set<RecursiveFunction>();
    const pending = [from];
    for (const f of pending) {
      for (const next of functions) {
        if (seen.has(next) || !uses(f, next)) continue;
        if (next === to) return true;
        seen.add(next);
        pending.push(next);
      }
    }
    return false;
  };

  const groups = new Map<Local, RecursiveGroup>();
  for (const first of functions) {
    if (groups.has(first.local) || !reaches(first, first)) continue;
    const all = functions.filter(
      (f) => f === first || (reaches(first, f) && reaches(f, first)),
    );
    all.sort((a, b) => a.site.pos - b.site.pos);
    // A function that only calls itself among others is a group of its own.
    const members = areReadyTogether(all)
      ? all
      : all.filter((f) => f === first && uses(f, f));
    if (members.length === 0) continue;
    const group: RecursiveGroup = {
      members,
      isInside: (node) => members.some((m) => isIn(node, m.lambda)),
    };
    for (const { local } of members) groups.set(local, group);
  }
  return groups;
}

/** They get their values after the last one, so nothing may use one before. */
function areReadyTogether(all: readonly RecursiveFunction[]): boolean {
  if (all.length === 1) return true;
  const last = all.at(-1)!;
  return (
    all.every((f) => listOf(f) === listOf(last)) &&
    all.every(({ local }) =>
      local.references.every(
        (r) =>
          r.node.pos >= last.site.end ||
          all.some((f) => isIn(r.node, f.lambda) || r.write?.node === f.site),
      ),
    )
  );
}
