/**
 * Plain TypeScript modules: a file with exported top-level functions,
 * constants, variables and enums, and no `export class`.
 *
 * GDScript has no free functions, but a script is a namespace of static
 * members, reached through `preload`. So the file becomes a script nobody
 * instantiates, one static member per declaration:
 *
 *   export function f() {}    → static func f():
 *   export const N = 5        → const N = 5
 *   export const list = []    → static var list = []
 *   export let count = 0      → static var count = 0
 *   export enum Mode { A }    → enum Mode { A }
 *
 * Inside the script the members go by their bare names, as in TypeScript. In
 * other files every reference is rewritten to the script that declares the
 * name (`module-imports.ts`), so renames, re-exports and `import * as M` all
 * come down to the same thing.
 *
 * The script gets no `class_name`: nothing in the source names it, and a
 * global name taken from the file could clash with another.
 */

import * as ts from '../../typescript/index.ts';
import {
  hasDeclareModifier,
  isAmbient,
  resolvedDeclarations,
} from '../common/gd-names.ts';
import { nullableGdType, tsTypeNodeToGdType } from '../common/index.ts';
import type { TransformContext } from '../common/index.ts';
import { emitFunction } from './class-members.ts';
import { isErasedFileStatement } from './erased-statements.ts';
import { emitFileScopeEnum } from './file-enum.ts';
import {
  emitDeclarationComments,
  emitTrailingComments,
} from './member-comments.ts';
import {
  reportBuiltinName,
  reportScriptMemberName,
} from './script-member-name.ts';
import { DEFAULT_NAME, defaultValue } from './module-default.ts';
import { waits } from './module-effects.ts';
import { emitClosed } from './prelude.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { inferredFloat } from './number-variable.ts';
import { provenDictionaryType } from './typed-dictionary.ts';

type ModuleStatement =
  ts.FunctionDeclaration | ts.VariableStatement | ts.EnumDeclaration;

function isModuleStatement(stmt: ts.Statement): stmt is ModuleStatement {
  return (
    (ts.isFunctionDeclaration(stmt) ||
      ts.isVariableStatement(stmt) ||
      ts.isEnumDeclaration(stmt)) &&
    !hasDeclareModifier(stmt)
  );
}

function hasModifier(stmt: ts.Statement, kind: ts.SyntaxKind): boolean {
  return (
    ts.canHaveModifiers(stmt) &&
    (stmt.getModifiers()?.some((m) => m.kind === kind) ?? false)
  );
}

const moduleFiles = new WeakMap<ts.SourceFile, boolean>();

/** True for a file that converts to a script of static members. */
export function isModuleFile(sf: ts.SourceFile): boolean {
  // Asked for every name that comes from a file.
  let known = moduleFiles.get(sf);
  if (known === undefined) moduleFiles.set(sf, (known = hasOnlyMembers(sf)));
  return known;
}

function hasOnlyMembers(sf: ts.SourceFile): boolean {
  if (sf.isDeclarationFile || !ts.isExternalModule(sf)) return false;
  const hasScriptClass = sf.statements.some(
    (s) =>
      ts.isClassDeclaration(s) &&
      hasModifier(s, ts.SyntaxKind.ExportKeyword) &&
      !hasDeclareModifier(s),
  );
  if (hasScriptClass) return false;
  const members = sf.statements.filter(isModuleStatement);
  const exportsByName = sf.statements.some(
    (s) => ts.isExportDeclaration(s) && !s.moduleSpecifier && !s.isTypeOnly,
  );
  const byDefault = sf.statements.find(ts.isExportAssignment);
  const hasDefault = !!byDefault && !byDefault.isExportEquals;
  return (
    members.some((s) => hasModifier(s, ts.SyntaxKind.ExportKeyword)) ||
    (members.length > 0 && (exportsByName || hasDefault)) ||
    // Not the name of a type.
    (hasDefault && !ts.isIdentifier(byDefault.expression))
  );
}

export type ModuleDeclaration =
  ts.FunctionDeclaration | ts.EnumDeclaration | ts.VariableDeclaration;

/** The declaration in a module file that a name resolves to, if it does. */
export function moduleDeclaration(
  checker: ts.TypeChecker,
  name: ts.Node,
): (ModuleDeclaration & { name: ts.Identifier }) | undefined {
  return resolvedDeclarations(checker, name).find(
    (d): d is ModuleDeclaration & { name: ts.Identifier } => {
      const stmt = ts.isVariableDeclaration(d) ? d.parent.parent : d;
      return (
        isModuleStatement(stmt as ts.Statement) &&
        ts.isSourceFile(stmt.parent) &&
        isModuleFile(stmt.parent) &&
        !!(d as ModuleDeclaration).name
      );
    },
  );
}

// ---- Emission ----

export function emitModule(
  sf: ts.SourceFile,
  t: TransformerDelegate,
  importConsts: readonly string[],
): void {
  const value = defaultValue(t.ctx.checker, sf);
  const code = sf.statements.filter(
    (s) => s === value || !isErasedFileStatement(s),
  );
  const start = t.getLineAndCol(code[0]!);
  t.emitter.writeLine('extends RefCounted', start.line, start.col);
  if (importConsts.length > 0) t.emitter.writeEmptyLine();
  for (const line of importConsts) {
    t.emitter.writeLine(line, start.line, start.col);
  }

  // Functions stand apart, everything else packs tight, as in a class body.
  let previous: ts.Statement | undefined;
  let afterOverload = false;
  for (const stmt of code) {
    if (stmt === value) {
      if (!previous || ts.isFunctionDeclaration(previous)) {
        t.emitter.writeEmptyLine();
      }
      previous = stmt;
      emitDefaultValue(value, t);
      continue;
    }
    if (!isModuleStatement(stmt)) {
      t.addDiagnostic(
        stmt,
        'error',
        'A file without an `export class` is a module: its functions, ' +
          'constants, variables and enums become static members of a script, ' +
          'and nothing else has a place there. Put a class in a file of its ' +
          'own, and code to run in a function.',
      );
      continue;
    }
    // An overload signature is a type; its comments go to the implementation.
    const isOverload =
      ts.isFunctionDeclaration(stmt) && !stmt.body && !!stmt.name;
    if (
      !previous ||
      ((ts.isFunctionDeclaration(stmt) || ts.isFunctionDeclaration(previous)) &&
        !afterOverload)
    ) {
      t.emitter.writeEmptyLine();
    }
    previous = stmt;
    afterOverload = isOverload;
    if (isOverload) {
      emitDeclarationComments(t, stmt);
      continue;
    }
    if (ts.isEnumDeclaration(stmt)) {
      reportScriptMemberName(t, stmt.name);
      emitFileScopeEnum(stmt, t, { leadingBlank: false });
    } else if (ts.isVariableStatement(stmt)) {
      emitModuleVariables(stmt, t);
    } else {
      emitModuleFunction(stmt, t);
    }
  }
}

function emitDefaultValue(
  stmt: ts.ExportAssignment,
  t: TransformerDelegate,
): void {
  emitDeclarationComments(t, stmt);
  reportWaiting(t, stmt.expression);
  const pos = t.getLineAndCol(stmt);
  t.emitter.writeLine(
    `static var ${DEFAULT_NAME} = ${emitClosed(t, stmt.expression)}`,
    pos.line,
    pos.col,
  );
  emitTrailingComments(t, stmt);
}

/** A static variable has its value at once, or none. */
function reportWaiting(t: TransformerDelegate, value: ts.Expression): void {
  if (!waits(t.ctx, value)) return;
  t.addDiagnostic(
    value,
    'error',
    'Godot loads a script at once and does not wait for its variables, so ' +
      'this one would stay `null`. Export an `async` function that returns ' +
      'the value.',
  );
}

function emitModuleFunction(
  node: ts.FunctionDeclaration,
  t: TransformerDelegate,
): void {
  emitDeclarationComments(t, node);
  if (!node.name) {
    t.addDiagnostic(node, 'error', 'A module function must have a name');
    return;
  }
  reportScriptMemberName(t, node.name);
  reportBuiltinName(t, node.name);
  emitFunction(t, node, `static func ${node.name.text}`);
  emitTrailingComments(t, node, { ownLine: true });
}

function emitModuleVariables(
  stmt: ts.VariableStatement,
  t: TransformerDelegate,
): void {
  const { flags, declarations } = stmt.declarationList;
  for (const decl of declarations) {
    emitDeclarationComments(t, decl === declarations[0] ? stmt : decl);
    if (!ts.isIdentifier(decl.name)) {
      t.addDiagnostic(
        decl,
        'error',
        'Destructuring is not supported in GDScript',
      );
      continue;
    }
    reportScriptMemberName(t, decl.name);
    const { initializer: init } = decl;
    if (init) reportWaiting(t, init);
    // `let x;` starts unset, which is `null`: it can only hold a class.
    const gdType =
      provenDictionaryType(
        t,
        decl,
        (init ? tsTypeNodeToGdType : nullableGdType)(
          decl.type,
          t.ctx.checker,
          t.currentClassName,
          t.ctx.registry,
        ),
      ) ?? inferredFloat(t, decl);
    const isConst =
      !!(flags & ts.NodeFlags.Const) && !!init && isConstant(t.ctx, init);
    const pos = t.getLineAndCol(decl);
    t.emitter.writeLine(
      `${isConst ? 'const' : 'static var'} ${decl.name.text}` +
        (gdType ? `: ${gdType}` : '') +
        (init ? ` = ${emitClosed(t, init)}` : ''),
      pos.line,
      pos.col,
    );
  }
  emitTrailingComments(t, stmt);
}

/**
 * True for an initializer GDScript takes in a `const`: a value it can compute
 * while parsing. Everything else is a `static var`, evaluated once when the
 * script loads, as a module's constants are in TypeScript. That includes
 * arrays and dictionaries, which a GDScript `const` would make read-only.
 */
function isConstant(ctx: TransformContext, expr: ts.Expression): boolean {
  const { checker, registry } = ctx;
  const every = (...nodes: readonly ts.Expression[]) =>
    nodes.every((n) => isConstant(ctx, n));

  if (
    ts.isNumericLiteral(expr) ||
    ts.isStringLiteralLikeNode(expr) ||
    expr.kind === ts.SyntaxKind.TrueKeyword ||
    expr.kind === ts.SyntaxKind.FalseKeyword ||
    expr.kind === ts.SyntaxKind.NullKeyword
  ) {
    return true;
  }
  if (
    ts.isParenthesizedExpression(expr) ||
    ts.isAsExpression(expr) ||
    ts.isSatisfiesExpression(expr) ||
    ts.isNonNullExpression(expr)
  ) {
    return every(expr.expression);
  }
  if (ts.isPrefixUnaryExpression(expr)) return every(expr.operand);
  if (ts.isBinaryExpression(expr)) return every(expr.left, expr.right);
  if (ts.isCallExpression(expr)) {
    const callee = expr.expression;
    if (!ts.isIdentifier(callee)) return false;
    if (!resolvedDeclarations(checker, callee).every(isAmbient)) return false;
    // A class loaded from a path is a constant, and names a type only as one.
    if (callee.text === 'preload') return true;
    return (
      !!registry?.isConstructor(callee.text) &&
      !/Array$|^(Dictionary|Callable|Signal|RID)$/.test(callee.text) &&
      every(...expr.arguments)
    );
  }
  const name = ts.isPropertyAccessExpression(expr) ? expr.name : expr;
  if (!ts.isIdentifier(name)) return false;
  const [d] = resolvedDeclarations(checker, name);
  if (d && ts.isEnumMember(d)) return true;
  const member = moduleDeclaration(checker, name);
  if (member && ts.isVariableDeclaration(member)) {
    return (
      !!(member.parent.flags & ts.NodeFlags.Const) &&
      !!member.initializer &&
      isConstant(ctx, member.initializer)
    );
  }
  // An engine constant: `PI`, `Vector2.ZERO`, `Node.NOTIFICATION_READY`.
  if (!d || !isAmbient(d)) return false;
  if (name === expr) {
    return !!registry?.getData().globalConstants.includes(name.text);
  }
  const { expression: owner } = expr as ts.PropertyAccessExpression;
  return (
    ts.isIdentifier(owner) &&
    !!registry &&
    !registry.isSingleton(owner.text) &&
    /^[A-Z][A-Z0-9_]*$/.test(name.text)
  );
}
