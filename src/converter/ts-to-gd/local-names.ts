/**
 * Locals that GDScript can't have under their TypeScript name.
 *
 * A `let` is only visible in its block, so `for (let i = 0; …)` can be written
 * twice in a function and an inner `x` may hide an outer one. GDScript has one
 * scope for a function: "There is already a variable named "i" declared in this
 * scope". Only a parameter of a lambda may repeat an outer name. A C-style `for`
 * and a bare `{ }` also leave their variables in the block around them, where
 * they hide a variable of the file or a static member of that name. And `_` is a
 * pattern there, no name, `match` and `func` start a statement, `Vector2.size()`
 * is about the type. The declaration that would clash goes out as `i2`, and so
 * does every reference to it.
 */

import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { wordsOf } from './fresh-names.ts';
import {
  getEnclosingClass,
  getOwnClassName,
  isShadowedByLocal,
  isStaticContext,
} from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** Words of GDScript that TypeScript takes for names. */
const KEYWORDS: ReadonlySet<string> = new Set([
  'and',
  'as',
  'assert',
  'breakpoint',
  'class_name',
  'elif',
  'func',
  'is',
  'match',
  'namespace',
  'not',
  'or',
  'pass',
  'preload',
  'self',
  'signal',
  'trait',
]);

/** The names visible at a point of a function, the blocks around it included. */
class Scope {
  readonly names = new Set<string>();
  readonly outer: Scope | undefined;

  constructor(outer?: Scope) {
    this.outer = outer;
  }

  has(name: string): boolean {
    return this.names.has(name) || !!this.outer?.has(name);
  }
}

interface Renames {
  readonly names: ReadonlySet<string>;
  readonly newNames: ReadonlySet<string>;
  readonly byDeclaration: ReadonlyMap<ts.Node, string>;
}

const renamesByFile = new WeakMap<ts.SourceFile, Renames>();

function isMatchCall(t: TransformerDelegate, node: ts.Node): boolean {
  return ts.isCallExpression(node) && t.isGdHelperCall(node, 'match');
}

function renamesOf(t: TransformerDelegate, file: ts.SourceFile): Renames {
  const known = renamesByFile.get(file);
  if (known) return known;
  const byDeclaration = new Map<ts.Node, string>();
  const names = new Set<string>();
  // A new name must not be one that the file uses for something else.
  const used = wordsOf(file);

  let hidden: ReadonlySet<string> = new Set();

  const declare = (d: ts.Node, name: ts.Node, scope: Scope, hides = false) => {
    if (!ts.isIdentifier(name)) return;
    let text = name.text;
    if (
      text === '_' ||
      KEYWORDS.has(text) ||
      hidden.has(text) ||
      t.ctx.registry?.isConstructor(text) ||
      (!hides && scope.has(text))
    ) {
      const base = text === '_' ? '_unused' : text;
      let alias = text === '_' ? base : `${base}2`;
      for (let i = 2; used.has(alias) || scope.has(alias); i++) {
        alias = `${base}${i}`;
      }
      byDeclaration.set(d, alias);
      names.add(text);
      text = alias;
    }
    scope.names.add(text);
  };

  const parameters = (
    fn: ts.SignatureDeclaration | ts.JSDocSignature,
    scope: Scope,
  ) => {
    for (const p of fn.parameters) {
      if (!ts.isParameterDeclaration(p)) continue;
      if (p.initializer) visit(p.initializer, scope);
      declare(p, p.name, scope, true);
    }
  };

  const statements = (nodes: readonly ts.Node[], scope: Scope) => {
    for (const node of nodes) visit(node, scope);
  };

  /** A function's body, or the branch a `do: () => { … }` becomes. */
  const body = (node: ts.Node, scope: Scope) => {
    if (ts.isBlock(node)) statements(node.statements, scope);
    else visit(node, scope);
  };

  const visit = (node: ts.Node, scope: Scope): void => {
    if (ts.isVariableDeclaration(node)) {
      if (node.initializer) visit(node.initializer, scope);
      declare(node, node.name, scope);
    } else if (ts.isBlock(node)) {
      const isBare =
        ts.isBlock(node.parent) || ts.isCaseOrDefaultClause(node.parent);
      statements(node.statements, isBare ? scope : new Scope(scope));
    } else if (ts.isForStatement(node)) {
      if (node.initializer) visit(node.initializer, scope);
      if (node.condition) visit(node.condition, scope);
      // The step goes to the end of the body, and sees what is in there.
      const inner = new Scope(scope);
      body(node.statement, inner);
      if (node.incrementor) visit(node.incrementor, inner);
    } else if (ts.isForOfStatement(node)) {
      visit(node.expression, scope);
      const inner = new Scope(scope);
      visit(node.initializer, inner);
      visit(node.statement, inner);
    } else if (ts.isCaseOrDefaultClause(node)) {
      if (ts.isCaseClause(node)) visit(node.expression, scope);
      statements(node.statements, new Scope(scope));
    } else if (isMatchCall(t, node)) {
      visitMatch(node as ts.CallExpression, scope);
    } else if (ts.isFunctionLike(node)) {
      const isLambda =
        ts.isArrowFunction(node) || ts.isFunctionExpression(node);
      const inner = new Scope(isLambda ? scope : undefined);
      parameters(node, inner);
      const { body: block } = node as ts.FunctionLikeDeclaration;
      if (block) body(block, inner);
    } else {
      node.forEachChild((child) => visit(child, scope));
    }
  };

  /** The functions in a `gd.match` go out as its branches. */
  const visitMatch = (call: ts.CallExpression, scope: Scope) => {
    const [value, cases] = call.arguments;
    if (value) visit(value, scope);
    if (!cases || !ts.isArrayLiteralExpression(cases)) return;
    for (const branch of cases.elements) {
      const inner = new Scope(scope);
      let literal: ts.Node = branch;
      if (ts.isArrowFunction(branch)) {
        for (const p of branch.parameters) declare(p, p.name, inner);
        literal = branch.body;
        while (ts.isParenthesizedExpression(literal)) {
          literal = literal.expression;
        }
      }
      literal.forEachChild((member) => {
        const run = ts.isPropertyAssignment(member)
          ? member.initializer
          : member;
        const isDo =
          member.kind !== ts.SyntaxKind.SyntaxList &&
          (member as ts.PropertyAssignment).name?.getText() === 'do';
        if (isDo && ts.isFunctionLike(run)) {
          const { body: block } = run as ts.FunctionLikeDeclaration;
          if (block) body(block, new Scope(inner));
        } else {
          visit(run, inner);
        }
      });
    }
  };

  // Outside of functions a name is a member, which is no local.
  const findFunctions = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) {
      hidden = hiddenNames(t, node);
      visit(node, new Scope());
    } else node.forEachChild(findFunctions);
  };
  findFunctions(file);

  const newNames = new Set(byDeclaration.values());
  const renames = { names, newNames, byDeclaration };
  renamesByFile.set(file, renames);
  return renames;
}

/**
 * Names of locals in `fn` that also stand for something outside of it, which
 * GDScript would not find behind the local.
 */
function hiddenNames(t: TransformerDelegate, fn: ts.Node): Set<string> {
  const declared = new Set<string>();
  // A `var` is there in the whole function.
  const everywhere = new Set<string>();
  const blockScoped = ts.NodeFlags.Let | ts.NodeFlags.Const;
  const find = (node: ts.Node): void => {
    if (
      (ts.isVariableDeclaration(node) || ts.isParameterDeclaration(node)) &&
      ts.isIdentifier(node.name)
    ) {
      declared.add(node.name.text);
      if (
        ts.isVariableDeclaration(node) &&
        !(node.parent.flags & blockScoped)
      ) {
        everywhere.add(node.name.text);
      }
    }
    node.forEachChild(find);
  };
  find(fn);
  const hidden = new Set<string>();
  if (declared.size === 0) return hidden;
  const look = (node: ts.Node): void => {
    if (ts.isTypeNode(node)) return;
    if (ts.isPropertyAccessExpression(node)) {
      const { name, expression } = node;
      // The one spelling left for `this.count` is `count`.
      if (declared.has(name.text) && isBareMember(t, expression)) {
        hidden.add(name.text);
      }
      look(expression);
      return;
    }
    if (
      ts.isIdentifier(node) &&
      declared.has(node.text) &&
      !everywhere.has(node.text) &&
      (node.parent as { name?: ts.Node }).name !== node &&
      !isShadowedByLocal(node, node.text)
    ) {
      hidden.add(node.text);
    }
    node.forEachChild(look);
  };
  look(fn);
  return hidden;
}

/** `this` or the class name in a static member of a class without a name. */
function isBareMember(t: TransformerDelegate, owner: ts.Expression): boolean {
  const isOwn =
    owner.kind === ts.SyntaxKind.ThisKeyword ||
    (ts.isIdentifier(owner) &&
      owner.text === getEnclosingClass(owner)?.name?.text);
  return (
    isOwn &&
    isStaticContext(owner) &&
    getOwnClassName(owner, t.currentClassName) === null
  );
}

/** The names that locals got here, for whoever needs one more. */
export function newNamesOfLocals(t: TransformerDelegate): ReadonlySet<string> {
  return renamesOf(t, t.ctx.sourceFile).newNames;
}

/** The new name of a local, for its declaration or a reference, or null. */
export function renamedLocal(
  t: TransformerDelegate,
  id: ts.Identifier,
): string | null {
  const { names, byDeclaration } = renamesOf(t, t.ctx.sourceFile);
  if (!names.has(id.text)) return null;
  for (const d of resolvedDeclarations(t.ctx.checker, id)) {
    const alias = byDeclaration.get(d);
    if (alias) return alias;
  }
  return null;
}
