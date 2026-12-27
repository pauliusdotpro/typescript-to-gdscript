/**
 * Writes the functions that use their own variable (`recursion-groups.ts`). Such
 * a function takes itself as an argument, and the variable gets it with that
 * argument filled in:
 *
 *     var fact_rec = func(n: int, fact_rec: Callable) -> int:
 *         return 1 if n < 2 else n * fact_rec.call(n - 1, fact_rec)
 *     var fact = fact_rec.bind(fact_rec)
 *
 * `bind` adds arguments behind those of the call, so a function that can take
 * fewer or more of them gets itself in front instead.
 */

import * as ts from '../../typescript/index.ts';
import { localName } from './accessor-field.ts';
import { capturesOf, type Lambda } from './captures.ts';
import { freshName } from './fresh-names.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { atom, opaque, type GdExpr } from './precedence.ts';
import type { RecursiveFunction, RecursiveGroup } from './recursion-groups.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** `fact_rec`: the function itself, before it has its last arguments. */
function rawName(t: TransformerDelegate, { local }: RecursiveFunction): string {
  return freshName(t, local.name, `${localName(t, local.name)}_rec`);
}

const rawNamesOf = (t: TransformerDelegate, group: RecursiveGroup) =>
  group.members.map((m) => rawName(t, m));

/** True when every call gives it the same number of arguments. */
const hasFixedCount = ({ lambda }: RecursiveFunction) =>
  lambda.parameters.every(
    (p) => !p.questionToken && !p.initializer && !p.dotDotDotToken,
  );

const memberFor = (group: RecursiveGroup, lambda: ts.Node) =>
  group.members.find((m) => m.lambda === lambda);

function groupOfLambda(
  t: TransformerDelegate,
  lambda: Lambda,
): RecursiveGroup | undefined {
  for (const group of new Set(capturesOf(t).recursion.values())) {
    if (memberFor(group, lambda)) return group;
  }
  return undefined;
}

/** The parameters of a lambda, with those for its group. */
export function withRecursiveParameters(
  t: TransformerDelegate,
  lambda: Lambda,
  params: string,
): string {
  const group = groupOfLambda(t, lambda);
  if (!group) return params;
  const own = rawNamesOf(t, group).map((name) => `${name}: Callable`);
  const all = hasFixedCount(memberFor(group, lambda)!)
    ? [params, ...own]
    : [...own, params];
  return all.filter((p) => p !== '').join(', ');
}

/** The function with the arguments for its group filled in. */
function boundFunction(
  t: TransformerDelegate,
  group: RecursiveGroup,
  fn: RecursiveFunction,
): GdExpr {
  const raw = rawName(t, fn);
  const own = rawNamesOf(t, group).join(', ');
  if (hasFixedCount(fn)) return atom(`${raw}.bind(${own})`);
  const args = freshName(t, fn.local.name, 'args');
  return opaque(`func(...${args}): return ${raw}.callv([${own}] + ${args})`);
}

/** The function a name stands for inside of its own group. */
function recursiveUse(
  t: TransformerDelegate,
  id: ts.Node,
): { group: RecursiveGroup; fn: RecursiveFunction } | null {
  const { byNode, recursion } = capturesOf(t);
  const local = byNode.get(id);
  const group = local && recursion.get(local);
  if (!group?.isInside(id)) return null;
  return { group, fn: group.members.find((m) => m.local === local)! };
}

/** `fact` in its own body, where it isn't called. */
export function emitRecursiveUse(
  t: TransformerDelegate,
  id: ts.Identifier,
): GdExpr | null {
  const use = recursiveUse(t, id);
  return use && boundFunction(t, use.group, use.fn);
}

/** `fact(n - 1)` in its own body, null for any other call. */
export function emitRecursiveCall(
  t: TransformerDelegate,
  call: ts.CallExpression,
  args: string,
): string | null {
  const use = recursiveUse(t, withoutOuterWrappers(call.expression));
  if (!use) return null;
  const own = rawNamesOf(t, use.group).join(', ');
  // A list over several lines has a comma behind each argument.
  const isLast = hasFixedCount(use.fn);
  const hasComma = call.arguments.length === 0 || /\n\s*$/.test(args);
  const list = isLast
    ? `${args}${hasComma ? '' : ', '}${own}`
    : `${own}${call.arguments.length === 0 ? '' : ', '}${args}`;
  return `${rawName(t, use.fn)}.call(${list})`;
}

/**
 * Write a function of a group for its declaration or assignment, and after the
 * last one the values of all of them, through `write`. False for a site that is
 * none of a group.
 */
export function emitRecursiveFunction(
  t: TransformerDelegate,
  site: ts.Node,
  write: (fn: RecursiveFunction, value: string) => void,
): boolean {
  const { recursion } = capturesOf(t);
  for (const group of new Set(recursion.values())) {
    const fn = group.members.find((m) => m.site === site);
    if (!fn) continue;
    const pos = t.getLineAndCol(site);
    t.emitter.writeLine(
      `var ${rawName(t, fn)} = ${t.emitExpression(fn.lambda)}`,
      pos.line,
      pos.col,
    );
    if (fn === group.members.at(-1)) {
      for (const m of group.members) write(m, boundFunction(t, group, m).text);
    }
    return true;
  }
  return false;
}
