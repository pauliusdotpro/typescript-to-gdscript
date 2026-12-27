/**
 * Locals a GDScript lambda has a copy of. It takes the copy when it is made, and
 * starts every call with it again. An arrow function shares the variable
 * instead, so where that makes a difference the copy is written out:
 *
 *     const speed2 = speed;             // changes after the lambda is made
 *     f = () => speed2;
 *     f = () => { let n2 = n; n2 += 1; return n2; }   // changed in the lambda
 */

import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';
import { escapeTsBindingName } from './identifiers.ts';
import { baseTypeName } from './type-inference.ts';

/** How a lambda has to get one of the locals around it. */
export interface LambdaCopy {
  name: string;
  /** Something is written to the variable after the lambda is made. */
  changesLater: boolean;
  /** The lambda writes to its copy. */
  changesInside: boolean;
}

/** The name of a local in the TypeScript, also inside a lambda with a copy. */
export function tsLocalName(ctx: GdToTsContext, name: string): string {
  return ctx.localCopies.get(name) ?? escapeTsBindingName(name);
}

/** `speed2`, a name the file doesn't have. */
export function copyName(ctx: GdToTsContext, name: string): string {
  for (let i = 2; ; i++) {
    const copy = `${name}${i}`;
    if (ctx.copyNames.has(copy)) continue;
    if (new RegExp(`\\b${copy}\\b`).test(ctx.source)) continue;
    ctx.copyNames.add(copy);
    return copy;
  }
}

const FUNCTIONS = new Set<string>([
  SyntaxType.Lambda,
  SyntaxType.FunctionDefinition,
  SyntaxType.ConstructorDefinition,
  SyntaxType.GetBody,
  SyntaxType.SetBody,
]);

function functionAround(node: SyntaxNode): SyntaxNode | null {
  let parent = node.parent;
  while (parent && !FUNCTIONS.has(parent.type)) parent = parent.parent;
  return parent;
}

/** The locals of the function around `lambda` that need a copy of their own. */
export function lambdaCopies(
  lambda: SyntaxNode,
  ctx: GdToTsContext,
): LambdaCopy[] {
  const own = parameterNames(lambda);
  const names = new Set<string>();
  const uses = (node: SyntaxNode) => {
    if (node.type === SyntaxType.Identifier) names.add(node.text);
    for (const child of node.namedChildren) uses(child);
  };
  const body = lambda.childForFieldName('body');
  if (body) uses(body);

  const around = functionAround(lambda);
  const copies: LambdaCopy[] = [];
  for (const name of names) {
    if (own.has(name) || !ctx.localVars.has(name)) continue;
    const changesInside = !!body && writesOf(body, name, ctx).length > 0;
    const changesLater =
      !!around &&
      writesOf(around, name, ctx).some((write) =>
        runsAfter(write, lambda, name),
      );
    if (changesInside || changesLater) {
      copies.push({ name, changesLater, changesInside });
    }
  }
  return copies;
}

export function parameterNames(fn: SyntaxNode): Set<string> {
  const names = new Set<string>();
  for (const child of fn.childForFieldName('parameters')?.namedChildren ?? []) {
    let node: SyntaxNode | undefined = child;
    while (node && node.type !== SyntaxType.Identifier) {
      node = node.namedChildren[0];
    }
    if (node) names.add(node.text);
  }
  return names;
}

/** The assignments to a local, without those of the lambdas in `node`. */
function writesOf(
  node: SyntaxNode,
  name: string,
  ctx: GdToTsContext,
): SyntaxNode[] {
  const writes: SyntaxNode[] = [];
  const visit = (child: SyntaxNode) => {
    if (child.type === SyntaxType.Lambda) return;
    if (
      child.type === SyntaxType.Assignment ||
      child.type === SyntaxType.AugmentedAssignment
    ) {
      const target = child.childForFieldName('left');
      if (target && writesTo(target, name, ctx)) writes.push(child);
    }
    child.namedChildren.forEach(visit);
  };
  node.namedChildren.forEach(visit);
  return writes;
}

/** `n = …`, and `v.x = …` for a value type, which is part of the variable. */
function writesTo(
  target: SyntaxNode,
  name: string,
  ctx: GdToTsContext,
): boolean {
  if (target.type === SyntaxType.Identifier) return target.text === name;
  if (
    target.type !== SyntaxType.Attribute &&
    target.type !== SyntaxType.Subscript
  ) {
    return false;
  }
  const [root] = target.namedChildren;
  if (root?.type !== SyntaxType.Identifier || root.text !== name) return false;
  const type = ctx.localVarTypes.get(name);
  // Arrays, dictionaries and objects are shared in GDScript as well.
  return (
    !!type &&
    ctx.registry.isConstructor(baseTypeName(type)) &&
    !/^(Array|Dictionary|Packed\w+Array)\b/.test(type)
  );
}

function isIn(node: SyntaxNode, outer: SyntaxNode): boolean {
  return node.startIndex >= outer.startIndex && node.endIndex <= outer.endIndex;
}

function runsAfter(
  write: SyntaxNode,
  lambda: SyntaxNode,
  name: string,
): boolean {
  if (write.endIndex > lambda.startIndex) return true;
  // Or in the next round of a loop that keeps the variable.
  const around = functionAround(lambda);
  let loop: SyntaxNode | null = lambda.parent;
  for (; loop && loop.id !== around?.id; loop = loop.parent) {
    if (
      loop.type !== SyntaxType.ForStatement &&
      loop.type !== SyntaxType.WhileStatement
    ) {
      continue;
    }
    if (declares(loop, name)) return false;
    if (isIn(write, loop)) return true;
  }
  return false;
}

/** True when each round of the loop has a variable of its own. */
function declares(loop: SyntaxNode, name: string): boolean {
  if (loop.childForFieldName('left')?.text === name) return true;
  const visit = (node: SyntaxNode): boolean =>
    node.type !== SyntaxType.Lambda &&
    ((node.type === SyntaxType.VariableStatement &&
      node.childForFieldName('name')?.text === name) ||
      node.namedChildren.some(visit));
  return visit(loop);
}
