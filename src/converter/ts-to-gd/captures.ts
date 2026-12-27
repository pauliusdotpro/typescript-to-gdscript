/**
 * Locals that a GDScript lambda can't share. It copies the locals it uses when
 * it is made, JavaScript shares them. The copy is as good as the variable as
 * long as nothing is written after it was taken. Every other captured local goes
 * out in a box, an array of one element (`count[0]`), which the copy shares.
 *
 * This is the analysis; `capture-boxes.ts` writes the boxes and `recursion.ts`
 * the functions that call themselves. Scopes are read off the syntax, once per
 * file. The checker is only asked whether `v.x = 1` writes to a value type.
 */

import * as ts from '../../typescript/index.ts';
import { effectiveNode, effectiveParent } from './effective-parent.ts';
import { isGdEvalCall } from './gd-helpers.ts';
import { isMatchBranch } from './match-branch.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { findRecursion, type RecursiveGroup } from './recursion-groups.ts';
import type { TransformerDelegate } from './transformer-types.ts';

export type LocalDeclaration = ts.VariableDeclaration | ts.ParameterDeclaration;

export type Lambda = ts.ArrowFunction | ts.FunctionExpression;

/** A place that uses a local; for raw GDScript the `gd.eval` call. */
export interface Reference {
  readonly node: ts.Node;
  /** The functions between the declaration and here, the outermost first. */
  readonly lambdas: readonly ts.Node[];
  /** Set when it writes. */
  readonly write?: Write;
}

interface Write {
  /** The whole assignment. */
  readonly node: ts.Node;
  /** `v` and `v.a` of `v.a.b = 1`: it writes `v` when all are value types. */
  readonly through: readonly ts.Expression[];
}

export interface Local {
  readonly decl: LocalDeclaration;
  readonly name: ts.Identifier;
  readonly references: Reference[];
  /** It has a value without a declaration of its own: a parameter, `for...of`. */
  readonly isGiven: boolean;
  /** How many functions are around the declaration. */
  readonly depth: number;
}

class Scope {
  /** Null for a name that isn't followed, which hides an outer one. */
  readonly names = new Map<string, Local | null>();
  readonly outer: Scope | undefined;
  constructor(outer?: Scope) {
    this.outer = outer;
  }
  find(name: string): Local | null | undefined {
    const own = this.names.get(name);
    return own === undefined ? this.outer?.find(name) : own;
  }
}

interface FileCaptures {
  readonly byNode: ReadonlyMap<ts.Node, Local>;
  readonly locals: readonly Local[];
  readonly boxed: ReadonlySet<Local>;
  readonly recursion: ReadonlyMap<Local, RecursiveGroup>;
}

const byFile = new WeakMap<ts.SourceFile, FileCaptures>();

export function capturesOf(t: TransformerDelegate): FileCaptures {
  const file = t.ctx.sourceFile;
  let captures = byFile.get(file);
  if (!captures) byFile.set(file, (captures = analyze(t, file)));
  return captures;
}

/** The local a node declares or uses, when it goes out in a box. */
export function boxedLocal(t: TransformerDelegate, id: ts.Node): Local | null {
  const { byNode, boxed } = capturesOf(t);
  const local = byNode.get(id);
  return local && boxed.has(local) ? local : null;
}

export function isBoxed(t: TransformerDelegate, id: ts.Node): boolean {
  return boxedLocal(t, id) !== null;
}

// ---- Reading the scopes ----

const RAW_NAME = /(?<![\w.$%&^@])[A-Za-z_]\w*/g;

/** The names raw GDScript uses, and those it assigns to. */
function rawNames(code: string): Map<string, boolean> {
  const plain = code.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|#.*/g, '""');
  const names = new Map<string, boolean>();
  for (const { 0: name, index } of plain.matchAll(RAW_NAME)) {
    const rest = plain.slice(index + name.length);
    const writes = /^\s*(?:\*\*|<<|>>|[-+*/%&|^])?=(?!=)/.test(rest);
    names.set(name, writes || !!names.get(name));
  }
  return names;
}

/** The assignment that writes to `id`, or to a part of the value in it. */
function writeOf(id: ts.Identifier): Write | undefined {
  const through: ts.Expression[] = [];
  let node = effectiveNode(id);
  for (;;) {
    const { parent } = node;
    if (ts.isBinaryExpression(parent)) {
      return parent.left === node &&
        isAssignmentOperator(parent.operatorToken.kind)
        ? { node: parent, through }
        : undefined;
    }
    if (
      ts.isPrefixUnaryExpression(parent) ||
      ts.isPostfixUnaryExpression(parent)
    ) {
      return parent.operator === ts.SyntaxKind.PlusPlusToken ||
        parent.operator === ts.SyntaxKind.MinusMinusToken
        ? { node: parent, through }
        : undefined;
    }
    const isMember =
      (ts.isPropertyAccessExpression(parent) ||
        ts.isElementAccessExpression(parent)) &&
      parent.expression === node;
    if (!isMember) return undefined;
    through.push(node as ts.Expression);
    node = effectiveNode(parent);
  }
}

/** A name that is no use of a variable: a member, a key. */
function isMemberName(id: ts.Identifier): boolean {
  const parent = id.parent as { name?: ts.Node; propertyName?: ts.Node };
  return (
    (parent.name === id && !ts.isShorthandPropertyAssignment(id.parent)) ||
    parent.propertyName === id
  );
}

function analyze(t: TransformerDelegate, file: ts.SourceFile): FileCaptures {
  const byNode = new Map<ts.Node, Local>();
  const locals: Local[] = [];

  const declare = (
    decl: LocalDeclaration,
    scope: Scope,
    depth: number,
    isGiven: boolean,
  ) => {
    const { name } = decl;
    if (!ts.isIdentifier(name)) return;
    const local: Local = { decl, name, references: [], isGiven, depth };
    locals.push(local);
    scope.names.set(name.text, local);
    byNode.set(name, local);
  };
  const declareAll = (
    nodes: readonly ts.Node[],
    scope: Scope,
    depth: number,
  ) => {
    for (const node of nodes) {
      const list = ts.isVariableStatement(node) ? node.declarationList : node;
      if (!ts.isVariableDeclarationList(list)) continue;
      const isGiven = ts.isForOfStatement(list.parent);
      for (const d of list.declarations) declare(d, scope, depth, isGiven);
    }
  };

  const refer = (
    node: ts.Node,
    name: string,
    scope: Scope,
    functions: readonly ts.Node[],
    write?: Write,
  ) => {
    const local = scope.find(name);
    if (!local) return;
    const lambdas = functions.slice(local.depth);
    local.references.push({ node, lambdas, write });
    if (ts.isIdentifier(node)) byNode.set(node, local);
  };

  /** `functions`: the functions around the node, the outermost first. */
  const visit = (
    node: ts.Node,
    scope: Scope,
    functions: readonly ts.Node[],
  ): void => {
    if (ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node)) {
      if (isMemberName(node)) return;
      refer(node, node.text, scope, functions, writeOf(node));
      return;
    }
    let inner = scope;
    let around = functions;
    if (ts.isFunctionLike(node)) {
      inner = new Scope(scope);
      if (!isMatchBranch(t, node)) around = [...functions, node];
      if (ts.isFunctionExpression(node) && node.name) {
        // `const f = function go() { … }`: `go` is the function, and so is `f`.
        const holder = effectiveNode(node).parent;
        const isConst =
          ts.isVariableDeclaration(holder) &&
          !!(holder.parent.flags & ts.NodeFlags.Const);
        const local = isConst ? byNode.get(holder.name) : undefined;
        inner.names.set(node.name.text, local ?? null);
      }
      for (const p of (node as ts.FunctionLikeDeclaration).parameters) {
        declare(p, inner, around.length, true);
      }
    } else if (ts.isBlock(node) || ts.isCaseOrDefaultClause(node)) {
      inner = new Scope(scope);
      declareAll(node.statements, inner, functions.length);
    } else if (ts.isForStatement(node) || ts.isForOfStatement(node)) {
      inner = new Scope(scope);
      if (node.initializer) {
        declareAll([node.initializer], inner, functions.length);
      }
    } else if (ts.isExpression(node) && isGdEvalCall(node)) {
      const [code] = (node as ts.CallExpression).arguments;
      if (!code || !ts.isStringLiteralLikeNode(code)) return;
      for (const [name, writes] of rawNames(code.text)) {
        const write = writes ? { node, through: [] } : undefined;
        refer(node, name, scope, functions, write);
      }
      return;
    }
    node.forEachChild((child) => visit(child, inner, around));
  };
  visit(file, new Scope(), []);

  const recursion = findRecursion(locals);
  const boxed = new Set(
    locals.filter((local) => needsBox(t, local, recursion.get(local))),
  );
  return { byNode, locals, boxed, recursion };
}

// ---- When a copy is not enough ----

function isIn(node: ts.Node, outer: ts.Node): boolean {
  return node.pos >= outer.pos && node.end <= outer.end;
}

/** The outermost functions that copy the local. */
export function capturing(
  local: Local,
  group: RecursiveGroup | undefined,
): Set<ts.Node> {
  const lambdas = local.references
    // A function gets itself and the others of its group as arguments.
    .filter((r) => !group?.isInside(r.node))
    .map((r) => r.lambdas[0])
    .filter((l) => l !== undefined);
  return new Set(lambdas);
}

function needsBox(
  t: TransformerDelegate,
  local: Local,
  group: RecursiveGroup | undefined,
): boolean {
  const lambdas = capturing(local, group);
  if (lambdas.size === 0) return false;
  const writes = local.references.filter(
    (r) =>
      r.write?.through.every((part) => isValueType(t, part)) &&
      !group?.isInside(r.node),
  );
  if (writes.some((w) => w.lambdas.length > 0)) return true;
  for (const lambda of lambdas) {
    // Used in its own initializer, or before its declaration.
    if (!local.isGiven && lambda.pos < local.decl.end) return true;
    for (const { write } of writes) {
      const { node } = write!;
      if (isNextIteration(local.decl, lambda, node)) continue;
      if (node.end > lambda.pos && !areExclusive(lambda, node)) return true;
      if (shareLoop(local.decl, lambda, node)) return true;
    }
  }
  return false;
}

/** `Vector2` and the like, where `v.x = 1` changes the variable. */
function isValueType(t: TransformerDelegate, node: ts.Expression): boolean {
  const { checker, diagInfo } = t.ctx;
  const type = checker.getNonNullableType(checker.getTypeAtLocation(node));
  return diagInfo.bannedInTypes.has(type.getSymbol()?.name ?? '');
}

/** The step of `for (let i = 0; …; i++)` writes the `i` of the next round. */
function isNextIteration(decl: ts.Node, lambda: ts.Node, write: ts.Node) {
  const loop = decl.parent.parent;
  if (!ts.isForStatement(loop) || !loop.incrementor) return false;
  return (
    isIn(write, loop.incrementor) &&
    (isIn(lambda, loop.statement) ||
      (!!loop.condition && isIn(lambda, loop.condition)))
  );
}

/** In different branches of one `if` or `switch`: only one of them runs. */
function areExclusive(a: ts.Node, b: ts.Node): boolean {
  for (let n = a; n.parent; n = n.parent) {
    const { parent } = n;
    if (!isIn(b, parent) || isIn(b, n)) continue;
    if (ts.isIfStatement(parent)) {
      const other =
        n === parent.thenStatement
          ? parent.elseStatement
          : parent.thenStatement;
      return n !== parent.expression && !!other && isIn(b, other);
    }
    // Without a `break` or `return` the next clause runs as well.
    return ts.isCaseOrDefaultClause(n) && !fallsThrough(n);
  }
  return false;
}

function fallsThrough(clause: ts.CaseOrDefaultClause): boolean {
  const last = clause.statements.at(-1);
  const end = last && ts.isBlock(last) ? last.statements.at(-1) : last;
  return !(
    end &&
    (ts.isBreakStatement(end) ||
      ts.isReturnStatement(end) ||
      ts.isContinueStatement(end))
  );
}

/** A loop around both that keeps the variable from round to round. */
export function shareLoop(
  decl: ts.Node,
  lambda: ts.Node,
  write: ts.Node,
): boolean {
  for (let n = lambda.parent; n && !isIn(decl, n); n = n.parent) {
    if (ts.isIterationStatement(n, false) && isIn(write, n)) return true;
  }
  return false;
}

/** The function an expression is, without the wrappers around it. */
export function lambdaIn(node: ts.Expression | undefined): Lambda | null {
  const inner = node && withoutOuterWrappers(node);
  return inner && (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner))
    ? inner
    : null;
}

/** `f` of a statement `f = () => …`, for the function in it. */
export function isWholeStatement(write: ts.Node): boolean {
  const parent = effectiveParent(write);
  return !!parent && ts.isExpressionStatement(parent);
}
