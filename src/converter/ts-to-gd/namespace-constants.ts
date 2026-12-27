/**
 * `export const LIST = []` in the namespace of a class. GDScript's `const` takes
 * only what it can compute while parsing, and makes an array or a dictionary
 * read-only: `LIST.append(1)` stops the function in the editor, and does nothing
 * in an exported game. So a constant that the program changes, or that has to be
 * computed when the game runs, is a `static var`.
 *
 * Whether it is changed depends on function bodies in any file, so the answer is
 * part of the cache key.
 */
import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { isAnonymousClassName } from '../common/index.ts';
import { isAssignmentTarget } from './access-rewrite.ts';
import { perProgram, type Program } from './class-chain.ts';
import { effectiveNode } from './effective-parent.ts';
import { isModuleFile } from './modules.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { getEnclosingClass, isStaticMember } from './own-class-ref.ts';
import { selfConstant } from './self-constant.ts';
import type { TransformerDelegate } from './transformer-types.ts';

type Constant = ts.VariableDeclaration & { name: ts.Identifier };

/** The names of the namespaces around a constant, null outside of any. */
function ownerOf(d: ts.Node): string[] | null {
  const path: string[] = [];
  for (let n: ts.Node | undefined = d.parent; n; n = n.parent) {
    if (ts.isFunctionLike(n) || ts.isClassLikeDeclaration(n)) return null;
    if (ts.isModuleDeclaration(n)) path.unshift(n.name.getText());
  }
  return path.length > 0 ? path : null;
}

function constantsIn(file: ts.SourceFile): Constant[] {
  const found: Constant[] = [];
  const visit = (statements: readonly ts.Statement[]): void => {
    for (const stmt of statements) {
      if (ts.isModuleDeclaration(stmt)) {
        if (stmt.body && ts.isModuleBlock(stmt.body)) {
          visit(stmt.body.statements);
        }
      } else if (
        ts.isVariableStatement(stmt) &&
        ts.isModuleBlock(stmt.parent) &&
        stmt.declarationList.flags & ts.NodeFlags.Const
      ) {
        for (const d of stmt.declarationList.declarations) {
          if (ts.isIdentifier(d.name) && !isAmbient(d)) {
            found.push(d as Constant);
          }
        }
      }
    }
  };
  visit(file.statements);
  return found;
}

const variables = perProgram<ts.Program, ReadonlySet<ts.Node>>();

/** The constants of all namespaces that go out as variables. */
function variableConstants(at: Program): ReadonlySet<ts.Node> {
  const known = variables(at).get(at.program);
  if (known) return known;
  const result = new Set<ts.Node>();
  variables(at).set(at.program, result);
  const files = ts.getCodeFiles(at.program).filter((f) => !f.isDeclarationFile);
  const all = files.flatMap(constantsIn);
  if (all.length === 0) return result;
  at.checker.prefetchSymbols(all.flatMap((d) => namesIn(d.initializer)));
  for (const d of all) {
    if (d.initializer && runsLater(at, d.initializer)) result.add(d);
  }
  const names = new Set(all.filter(hasContent).map((d) => d.name.text));
  const usesIn = (file: ts.SourceFile) =>
    [...names].flatMap((name) => changingUses(at, file).get(name) ?? []);
  const changing = files.filter((file) => usesIn(file).length > 0);
  at.checker.prefetchSymbols(changing.flatMap(usesIn));
  for (const file of changing) {
    for (const d of changedIn(at, file, names)) {
      if (all.includes(d as Constant)) result.add(d);
    }
  }
  // One that is made of such a variable is none either.
  for (let size = -1; size !== result.size;) {
    size = result.size;
    for (const d of all) {
      const uses = (n: ts.Node): boolean =>
        (ts.isIdentifier(n) &&
          names.has(n.text) &&
          resolvedDeclarations(at.checker, n).some((x) => result.has(x))) ||
        !!n.forEachChild(uses);
      if (d.initializer && !result.has(d) && uses(d.initializer)) result.add(d);
    }
  }
  return result;
}

/** False for a number or text, which can't change. */
const hasContent = (d: Constant): boolean => {
  const init = d.initializer && withoutOuterWrappers(d.initializer);
  return (
    !!init &&
    !ts.isNumericLiteral(init) &&
    !ts.isStringLiteralLikeNode(init) &&
    !ts.isPrefixUnaryExpression(init) &&
    !ts.isBinaryExpression(init)
  );
};

function namesIn(node: ts.Node | undefined): ts.Identifier[] {
  const names: ts.Identifier[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isTypeNode(n)) return;
    if (ts.isIdentifier(n)) names.push(n);
    n.forEachChild(visit);
  };
  if (node) visit(node);
  return names;
}

/** True for a value Godot can't have before the game runs. */
function runsLater(at: Program, node: ts.Node): boolean {
  if (ts.isTypeNode(node)) return false;
  if (ts.isNewExpression(node) || ts.isFunctionLike(node)) return true;
  if (ts.isAwaitExpression(node)) return true;
  if (ts.isCallExpression(node)) {
    const callee = withoutOuterWrappers(node.expression);
    const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
    const [d] = resolvedDeclarations(at.checker, name);
    if (d && !isAmbient(d)) return true;
    // `JSON.parse_string(…)`
    if (
      ts.isPropertyAccessExpression(callee) &&
      ts.isIdentifier(callee.expression) &&
      at.registry?.isSingleton(callee.expression.text)
    ) {
      return true;
    }
  }
  if (ts.isIdentifier(node)) {
    const [d] = resolvedDeclarations(at.checker, node);
    if (!d || isAmbient(d)) return false;
    if (ts.isPropertyDeclaration(d) && isStaticMember(d)) return true;
    if (
      ts.isVariableDeclaration(d) &&
      ts.isSourceFile(d.parent.parent.parent) &&
      isModuleFile(d.getSourceFile()) &&
      !(d.parent.flags & ts.NodeFlags.Const)
    ) {
      return true;
    }
  }
  return !!node.forEachChild((child) => runsLater(at, child));
}

const uses = new WeakMap<ts.SourceFile, Map<string, ts.Identifier[]>>();

/** The names in a file whose value it may change, or gives to a local. */
function changingUses(
  at: Program,
  file: ts.SourceFile,
): ReadonlyMap<string, readonly ts.Identifier[]> {
  const known = uses.get(file);
  if (known) return known;
  const found = new Map<string, ts.Identifier[]>();
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node)) {
      const { outer, steps } = wholeAccess(node);
      if (
        localFor(effectiveNode(outer).parent) ||
        mayChange(at, outer, steps)
      ) {
        const list = found.get(node.text);
        if (list) list.push(node);
        else found.set(node.text, [node]);
      }
    }
    node.forEachChild(visit);
  };
  visit(file);
  uses.set(file, found);
  return found;
}

/** Constants whose content `file` changes, itself or through a local. */
function changedIn(
  at: Program,
  file: ts.SourceFile,
  names: ReadonlySet<string>,
): ts.Declaration[] {
  const { checker } = at;
  const changed: ts.Declaration[] = [];
  const aliases = new Map<string, ts.Declaration[]>();
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node)) {
      const wanted = names.has(node.text) || aliases.has(node.text);
      if (!wanted) return;
      const { outer, steps } = wholeAccess(node);
      const { parent } = effectiveNode(outer);
      const local = localFor(parent);
      if (!local && !mayChange(at, outer, steps)) return;
      const [d] = resolvedDeclarations(checker, node);
      const constants = names.has(node.text) && d ? [d] : [];
      constants.push(
        ...(aliases.get(node.text) ?? []).filter(
          () => d && ts.findAncestor(d, ts.isFunctionLike),
        ),
      );
      if (constants.length === 0) return;
      if (isChange(at, outer, steps)) changed.push(...constants);
      if (local && parent !== d) {
        aliases.set(local.text, [
          ...(aliases.get(local.text) ?? []),
          ...constants,
        ]);
      }
      return;
    }
    // The loop before its body, which uses its variable.
    if (ts.isForOfStatement(node)) {
      visit(node.expression);
      visit(node.statement);
      return;
    }
    node.forEachChild(visit);
  };
  visit(file);
  return changed;
}

/** The variable that a declaration or a loop around a value gives it to. */
function localFor(parent: ts.Node): ts.Identifier | undefined {
  const name = ts.isVariableDeclaration(parent)
    ? parent.name
    : ts.isForOfStatement(parent) &&
        ts.isVariableDeclarationList(parent.initializer)
      ? parent.initializer.declarations[0]!.name
      : undefined;
  return name && ts.isIdentifier(name) ? name : undefined;
}

/** `isChange` without a look at the type, which takes time. */
function mayChange(at: Program, outer: ts.Expression, steps: number): boolean {
  if (steps > 0 && isAssignmentTarget(outer)) return true;
  const { parent } = effectiveNode(outer);
  if (ts.isDeleteExpression(parent)) return true;
  return (
    ts.isPropertyAccessExpression(parent) &&
    !['Array', 'Dictionary'].every(
      (owner) => at.registry?.isConstMethod(owner, parent.name.text) === true,
    )
  );
}

/** `Foo.LIST[0].x` around `LIST`, and how many steps lead on from it. */
function wholeAccess(name: ts.Identifier): {
  outer: ts.Expression;
  steps: number;
} {
  let outer: ts.Expression = name;
  const { parent } = name;
  if (ts.isPropertyAccessExpression(parent) && parent.name === name) {
    outer = parent;
  }
  let steps = 0;
  for (;;) {
    const around = effectiveNode(outer).parent;
    const inner = effectiveNode(outer);
    if (
      (ts.isPropertyAccessExpression(around) ||
        ts.isElementAccessExpression(around)) &&
      around.expression === inner
    ) {
      const call = effectiveNode(around).parent;
      // `LIST.append(…)`: the function is no step.
      if (ts.isCallExpression(call) && call.expression === around) break;
      outer = around;
      steps++;
    } else {
      break;
    }
  }
  return { outer, steps };
}

function isChange(at: Program, outer: ts.Expression, steps: number): boolean {
  if (steps > 0 && isAssignmentTarget(outer)) return true;
  const inner = effectiveNode(outer);
  const { parent } = inner;
  if (ts.isDeleteExpression(parent)) return true;
  if (!ts.isPropertyAccessExpression(parent) || parent.expression !== inner) {
    return false;
  }
  const type = at.checker.getTypeAtLocation(outer);
  const method = parent.name.text;
  const owner = at.checker.isArrayType(type) ? 'Array' : 'Dictionary';
  const names = [type.getAliasSymbol()?.name, type.getSymbol()?.name, owner];
  const name = names.find((n) => n && at.registry?.isConstructor(n));
  return !!name && at.registry?.isConstMethod(name, method) === false;
}

/** True for a namespace constant that goes out as a `static var`. */
export const isVariableConstant = (at: Program, d: ts.Node): boolean =>
  variableConstants(at).has(d);

/**
 * How a bare name reaches such a variable: an inner class sees the constants of
 * the script around it, and not its variables.
 */
export function emitVariableConstant(
  t: TransformerDelegate,
  node: ts.Identifier,
): string | null {
  const [d] = resolvedDeclarations(t.ctx.checker, node);
  if (!d || !ts.isVariableDeclaration(d) || !isVariableConstant(t.ctx, d)) {
    return null;
  }
  const owner = ownerOf(d);
  if (!owner || d.name === node) return null;
  if (getEnclosingClass(node)?.name?.text === owner.at(-1)) return null;
  const [script, ...inner] = owner as [string, ...string[]];
  if (!isAnonymousClassName(script)) return [...owner, node.text].join('.');
  return inner.length > 0
    ? [...inner, node.text].join('.')
    : `${selfConstant(script)}.${node.text}`;
}

/** Every such constant of the program, for the cache key. */
export function variableConstantNames(at: Program): string[] {
  return [...variableConstants(at)].map(
    (d) => `${d.getSourceFile().fileName}:${(d as Constant).name.text}`,
  );
}
