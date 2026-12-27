/**
 * What importing a file runs. JavaScript evaluates every imported file once, in
 * the order of the imports. Godot runs the static variables of a script when it
 * loads it, and a script loads what it preloads, in the order of the constants.
 */
import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { perProgram, type Program } from './class-chain.ts';
import { resolveImportedFile } from './imports.ts';
import { isModuleFile } from './modules.ts';
import { isStaticMember } from './own-class-ref.ts';
import { EffectScan } from './run-effects.ts';

const isCodeFile = (file: ts.SourceFile) => !file.isDeclarationFile;

/** The class a file is the script of. */
export function scriptClassOf(
  file: ts.SourceFile,
): ts.ClassDeclaration | undefined {
  return file.statements.find(
    (s): s is ts.ClassDeclaration =>
      ts.isClassDeclaration(s) &&
      !!s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword),
  );
}

/** The files a file imports or re-exports for more than their types. */
function dependencies(
  { checker }: Pick<Program, 'checker'>,
  file: ts.SourceFile,
): ts.SourceFile[] {
  return file.statements.flatMap((stmt) => {
    const specifier =
      ts.isImportDeclaration(stmt) && importsValue(checker, stmt)
        ? stmt.moduleSpecifier
        : ts.isExportDeclaration(stmt) && !stmt.isTypeOnly
          ? stmt.moduleSpecifier
          : undefined;
    const target = specifier && resolveImportedFile(specifier, checker);
    return target && isCodeFile(target) ? [target] : [];
  });
}

/**
 * True for an import TypeScript leaves in: one without names, or with one that
 * is used as a value.
 */
export function importsValue(
  checker: ts.TypeChecker,
  stmt: ts.ImportDeclaration,
): boolean {
  const clause = stmt.importClause;
  if (!clause) return true;
  if (ts.isTypeOnlyClause(clause)) return false;
  const { namedBindings } = clause;
  const names = [
    ...(clause.name ? [clause.name] : []),
    ...(!namedBindings
      ? []
      : ts.isNamespaceImport(namedBindings)
        ? [namedBindings.name]
        : namedBindings.elements
            .filter((e) => !e.isTypeOnly)
            .map((e) => e.name)),
  ];
  const values = usedValues(stmt.getSourceFile());
  return names.some((n) => ts.isIdentifier(n) && values.has(n.text));
}

const usedNames = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

/** Names that stand in an expression somewhere in the file. */
function usedValues(file: ts.SourceFile): ReadonlySet<string> {
  const known = usedNames.get(file);
  if (known) return known;
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    if (ts.isIdentifier(node)) names.add(node.text);
    node.forEachChild(visit);
  };
  visit(file);
  usedNames.set(file, names);
  return names;
}

/**
 * The scripts that evaluating `file` loads, in the order of JavaScript: itself,
 * or what a file without a script of its own re-exports.
 */
export function scriptsOf(
  at: Pick<Program, 'checker'>,
  file: ts.SourceFile,
  seen = new Set<ts.SourceFile>(),
): ts.SourceFile[] {
  if (seen.has(file)) return [];
  seen.add(file);
  if (isModuleFile(file) || scriptClassOf(file)) return [file];
  return dependencies(at, file).flatMap((f) => scriptsOf(at, f, seen));
}

const effects = perProgram<ts.SourceFile, boolean>();

/** True when loading a file does more than set variables of its own. */
export function hasEffects(at: Program, file: ts.SourceFile): boolean {
  const answers = effects(at);
  const known = answers.get(file);
  if (known !== undefined) return known;
  answers.set(file, false);
  const result =
    runsCode(at, file) || dependencies(at, file).some((f) => hasEffects(at, f));
  answers.set(file, result);
  return result;
}

function runsCode(at: Program, file: ts.SourceFile): boolean {
  const run = new EffectScan(at);
  for (const stmt of file.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const d of stmt.declarationList.declarations) {
        if (d.initializer) run.scan(d.initializer);
      }
    } else if (ts.isExportAssignment(stmt)) {
      run.scan(stmt.expression);
    } else if (ts.isClassDeclaration(stmt)) {
      for (const m of stmt.members) {
        if (!isStaticMember(m)) continue;
        if (ts.isPropertyDeclaration(m) && m.initializer) {
          run.scan(m.initializer);
        } else if (
          ts.isMethodDeclaration(m) &&
          m.body &&
          m.name.getText() === '_static_init'
        ) {
          run.scan(m.body);
        }
      }
    }
  }
  return run.effects.own;
}

/** An `await` in `node` that lets other code run before it goes on. */
export function waits(
  at: Pick<Program, 'checker'>,
  node: ts.Node,
  seen = new Set<ts.Node>(),
): boolean {
  if (seen.has(node)) return false;
  seen.add(node);
  const find = (n: ts.Node): boolean => {
    if (ts.isFunctionLike(n)) return false;
    if (ts.isAwaitExpression(n) && isWaitedFor(at, n.expression, seen)) {
      return true;
    }
    return !!n.forEachChild(find);
  };
  return find(node);
}

function isWaitedFor(
  at: Pick<Program, 'checker'>,
  value: ts.Expression,
  seen: Set<ts.Node>,
): boolean {
  const type = at.checker.getTypeAtLocation(value);
  const name = (type.getAliasSymbol() ?? type.getSymbol())?.name;
  if (name === 'Signal') return true;
  if (!ts.isCallExpression(value)) return false;
  return resolvedDeclarations(at.checker, calleeName(value)).some((d) => {
    if (isAmbient(d)) return name === 'Promise';
    const fn = ts.isVariableDeclaration(d) ? d.initializer : d;
    const { body } = (fn ?? d) as Partial<ts.FunctionDeclaration>;
    return !!body && waits(at, body, seen);
  });
}

const calleeName = ({ expression: e }: ts.CallExpression): ts.Node =>
  ts.isPropertyAccessExpression(e) ? e.name : e;
