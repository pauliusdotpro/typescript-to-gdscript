/**
 * Which script constants a file gets beside those its names need, how they are
 * called, and in which order they stand.
 */
import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import {
  gdFilenameToAnonymousClassName,
  isAnonymousClassName,
  type TransformContext,
} from '../common/index.ts';
import { classesAbove, isScriptClass, type Program } from './class-chain.ts';
import { computeImportPath, resolveImportedFile } from './imports.ts';
import {
  hasEffects,
  importsValue,
  scriptClassOf,
  scriptsOf,
} from './module-effects.ts';
import { isModuleFile, moduleDeclaration } from './modules.ts';

/** `_Combat` for `combat.ts`. */
export const constantName = (file: ts.SourceFile): string =>
  gdFilenameToAnonymousClassName(file.fileName.replace(/\.ts$/, '.gd'));

interface Loaded {
  file: ts.SourceFile;
  stmt: ts.ImportDeclaration;
}

/** The scripts the imports of a file evaluate, in the order of JavaScript. */
function loadedScripts(at: Program, sourceFile: ts.SourceFile): Loaded[] {
  const seen = new Set<ts.SourceFile>([sourceFile]);
  return sourceFile.statements.flatMap((stmt): Loaded[] => {
    if (!ts.isImportDeclaration(stmt) || !importsValue(at.checker, stmt)) {
      return [];
    }
    const file = resolveImportedFile(stmt.moduleSpecifier, at.checker);
    if (!file || file.isDeclarationFile) return [];
    return scriptsOf(at, file, seen).map((f) => ({ file: f, stmt }));
  });
}

/**
 * The files that have to be loaded although no name of theirs is used: those a
 * bare `import './x'` runs, and modules that come along with another one. A class
 * runs when it is first used.
 */
export function loadedForEffects(
  at: Program,
  sourceFile: ts.SourceFile,
): Loaded[] {
  return loadedScripts(at, sourceFile).filter(
    ({ file, stmt }) =>
      (isModuleFile(file) || !stmt.importClause) && hasEffects(at, file),
  );
}

/** Put the constants in the order in which JavaScript runs their files. */
export function sortConstants(
  ctx: TransformContext,
  sourceFile: ts.SourceFile,
  consts: string[],
): void {
  if (consts.length < 2) return;
  const paths = loadedScripts(ctx, sourceFile).map(({ file }) =>
    computeImportPath(file.fileName, ctx),
  );
  const rank = (line: string) => {
    const at = paths.indexOf(/preload\("([^"]*)"\)/.exec(line)?.[1]);
    return at < 0 ? paths.length : at;
  };
  // `sort` keeps the order of equal ones.
  consts.sort((a, b) => rank(a) - rank(b));
}

/**
 * The names of script constants in the classes above, each with what it stands
 * for. A child can't have a constant of the same name.
 */
export function constantsAbove(
  at: Program,
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  const cls = scriptClassOf(sourceFile);
  if (!cls) return names;
  const files = new Set(
    classesAbove(at, cls)
      .filter(isScriptClass)
      .map((c) => c.getSourceFile()),
  );
  files.delete(sourceFile);
  for (const file of files) {
    for (const [name, target] of constantsOf(at, file)) names.set(name, target);
  }
  return names;
}

function constantsOf(at: Program, file: ts.SourceFile): Map<string, string> {
  const { checker } = at;
  const names = new Map<string, string>();
  for (const stmt of file.statements) {
    if (!ts.isImportDeclaration(stmt)) continue;
    if (ts.isTypeOnlyClause(stmt.importClause)) continue;
    const target = resolveImportedFile(stmt.moduleSpecifier, checker);
    for (const script of target ? scriptsOf(at, target) : []) {
      if (isModuleFile(script)) names.set(constantName(script), 'module');
    }
    const bindings = stmt.importClause?.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) {
      names.set(bindings.name.text, 'module');
      continue;
    }
    for (const { name, isTypeOnly } of bindings.elements) {
      if (isTypeOnly) continue;
      const what = constantTarget(checker, name);
      if (what) names.set(name.text, what);
    }
  }
  return names;
}

/** What the constant for an imported class or enum holds; null for no constant. */
export function constantTarget(
  checker: ts.TypeChecker,
  name: ts.Node,
): string | null {
  const [d] = resolvedDeclarations(checker, name);
  if (!d) return null;
  const file = d.getSourceFile().fileName;
  if (ts.isClassDeclaration(d)) {
    const own = d.name?.text ?? '';
    return isAnonymousClassName(own) || own !== name.getText() ? file : null;
  }
  return ts.isEnumDeclaration(d) && moduleDeclaration(checker, name)
    ? `${file}#${d.name.text}`
    : null;
}
