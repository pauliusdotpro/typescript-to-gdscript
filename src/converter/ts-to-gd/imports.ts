/**
 * TS→GD import processing.
 *
 * Translates `import { … } from '…'` statements at the top of a TS source
 * file into the GDScript output, following the project's anonymous-class
 * convention:
 *
 *   - Non-anonymous (regular `class_name X`) class, no rename →
 *     skip emission. The class is globally available in GD by virtue of
 *     `class_name`; no `const` alias needed.
 *
 *   - Non-anonymous, renamed (`import { Foo as Bar }`) →
 *     `const Bar = preload("res://path/to/Foo.gd")` so the local TS
 *     identifier resolves to the same script in GD.
 *
 *   - Anonymous (`_FilenameClass` — see `gdFilenameToAnonymousClassName`)
 *     class, with or without rename →
 *     `const <local> = preload("res://path/to/file.gd")`. Anonymous
 *     classes have no `class_name`, so a `const` alias is the only way
 *     to refer to them at all.
 *
 *   - A function, constant or enum of a plain module → `module-imports.ts`.
 *
 *   - `import X from '…'` (default) and `import * as X from '…'`
 *     (namespace) of a class file → hard error. GDScript has no equivalent.
 *
 *   - `import type { … }` and per-binding `import { type X }` →
 *     skip silently (TS-only, erased at runtime).
 *
 * The collected `consts` list is emitted by the transformer right after
 * `class_name`/`extends`. The `importMap` is consulted later for the
 * `extends "res://…"` rewrite (when extending an anonymous class) and
 * for field-name conflict detection.
 */

import * as ts from '../../typescript/index.ts';
import { realpathSync } from 'fs';
import { dirname, isAbsolute, relative, resolve } from 'path';
import { TSTOGD_MODULES_DIR } from '../../external-packages/index.ts';
import { tsToGdPath } from '../../config/gd-paths.ts';
import {
  isAnonymousClassName,
  type TransformContext,
  type TransformDiagnostic,
} from '../common/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { importedDefault } from './module-default.ts';
import { moduleDeclaration } from './modules.ts';

/**
 * One entry per LOCAL name in the importing file's scope. Keyed by the
 * local identifier (post-rename). Only includes imports we actually
 * care about — i.e. those that need a `const` alias OR are candidates
 * for the `extends "res://…"` rewrite. Skipped imports (regular global
 * GD classes) and type-only imports are NOT in the map.
 */
export interface ImportEntry {
  /**
   * Name as exported from the source module, used to decide whether
   * the target is anonymous. Same as `localName` when no `as` rename.
   */
  importedName: string;
  /** True iff `importedName` follows the `_FilenameClass` convention. */
  isAnonymous: boolean;
  /**
   * `res://…` path of the target's `.gd` mirror. Already forward-slashed
   * and ready to drop into a `preload(…)` or `extends "…"` literal.
   */
  resPath: string;
  /** TS AST node — used for accurate diagnostic anchoring. */
  node: ts.Node;
}

export interface ProcessImportsResult {
  /** Lines to emit at the top of the GD output, e.g. `const Foo = preload("res://…")`. */
  consts: string[];
  /** Local-name → entry map used by `extends`-rewriting and field-conflict checks. */
  importMap: Map<string, ImportEntry>;
  /** Errors produced by import processing (unsupported forms, unresolvable specifiers, …). */
  errors: TransformDiagnostic[];
}

export function processImports(
  sourceFile: ts.SourceFile,
  ctx: TransformContext,
): ProcessImportsResult {
  const consts: string[] = [];
  const importMap = new Map<string, ImportEntry>();
  const errors: TransformDiagnostic[] = [];

  for (const stmt of sourceFile.statements) {
    if (!ts.isImportDeclaration(stmt)) continue;

    // Whole-import `import type { … }` is TS-only — drop entirely.
    if (ts.isTypeOnlyClause(stmt.importClause)) continue;

    const clause = stmt.importClause;
    if (!clause) {
      // `import "./side-effect"` — no bindings, nothing to translate.
      continue;
    }

    // Default import: `import X from '…'` — unsupported.
    if (clause.name) {
      errors.push(
        diagOf(
          ctx,
          clause.name,
          `Default imports are not supported in TS→GD (no GDScript equivalent). Use \`import { X } from '...'\` instead.`,
        ),
      );
      // Continue processing named bindings on the same statement, if any.
    }

    // Namespace import: `import * as X from '…'` — only of a plain module
    // (`module-imports.ts`), there is no value for the exports of a class file.
    if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      if (exportsModuleMembers(stmt.moduleSpecifier, ctx.checker)) continue;
      errors.push(
        diagOf(
          ctx,
          clause.namedBindings,
          `Namespace imports (\`import * as X\`) are not supported in TS→GD (GDScript has no module namespace), except from a file with only functions, constants and enums.`,
        ),
      );
      continue;
    }

    if (!clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) {
      continue;
    }

    const specifier = stmt.moduleSpecifier;
    if (!ts.isStringLiteral(specifier)) continue;

    for (const element of clause.namedBindings.elements) {
      if (element.isTypeOnly || !isClassImport(element, ctx.checker)) continue;
      // `localName` is what the rest of the TS source uses; `importedName`
      // is the class's own name, whatever the files in between export it as.
      const localName = element.name.text;
      const declared = resolvedDeclarations(ctx.checker, element.name).find(
        ts.isClassDeclaration,
      );
      const importedName =
        declared?.name?.text ?? element.propertyName?.text ?? localName;
      const isAnonymous = isAnonymousClassName(importedName);
      if (!isAnonymous && localName === importedName) continue;

      // The script is the one of the file that declares the class: a file
      // that only re-exports it has none.
      const file =
        declared?.getSourceFile() ??
        resolveImportedFile(specifier, ctx.checker);
      const targetTsPath = file && tsSourcePath(file);
      if (!targetTsPath) {
        errors.push(
          diagOf(
            ctx,
            specifier,
            `Runtime import ${JSON.stringify(specifier.text)} must resolve to a TypeScript source file.`,
          ),
        );
        break;
      }

      // Compute the corresponding `.gd` path and `res://` form.
      const resPath = computeImportPath(targetTsPath, ctx);
      if (!resPath) {
        errors.push(
          diagOf(
            ctx,
            specifier,
            `Runtime import ${JSON.stringify(specifier.text)} is outside tsDir and is not a linked tstogd library.`,
          ),
        );
        break;
      }

      consts.push(`const ${localName} = preload("${resPath}")`);
      importMap.set(localName, {
        importedName,
        isAnonymous,
        resPath,
        node: element,
      });
    }
  }

  return { consts, importMap, errors };
}

/**
 * False for an import that names no script: a member of a plain module
 * (`module-imports.ts`), or a type TypeScript erases. A name that resolves
 * nowhere is judged by its spelling.
 */
function isClassImport(
  element: ts.ImportSpecifier,
  checker: ts.TypeChecker,
): boolean {
  if (moduleDeclaration(checker, element.name)) return false;
  if (importedDefault(checker, element.name)) return false;
  const declarations = resolvedDeclarations(checker, element.name);
  return (
    declarations.length === 0 ||
    !declarations.every(
      (d) => ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d),
    )
  );
}

/** True when an import path leads to plain modules, a barrel included. */
function exportsModuleMembers(
  specifier: ts.Expression,
  checker: ts.TypeChecker,
): boolean {
  const symbol = checker.getSymbolAtLocation(specifier);
  if (!symbol) return false;
  return checker.getExportsOfModule(symbol).some((exported) => {
    const target =
      exported.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(exported)
        : exported;
    return ts.getDeclarations(target).some((d) => {
      const { name } = d as Partial<ts.ClassDeclaration>;
      return !!name && !!moduleDeclaration(checker, name);
    });
  });
}

// ─── Path helpers ───────────────────────────────────────────────

/** The absolute path of a `.ts` file, undefined for a declaration file. */
function tsSourcePath(file: ts.SourceFile): string | undefined {
  const path = resolve(file.fileName);
  return path.endsWith('.ts') && !path.endsWith('.d.ts') ? path : undefined;
}

/**
 * Resolve an import through the active program's checker, so it follows
 * the program's compiler options and host (no `ts.sys`, which a browser
 * lacks) and only sees files the program holds.
 */
export function resolveImportedFile(
  specifier: ts.Expression,
  checker: ts.TypeChecker,
): ts.SourceFile | undefined {
  return ts
    .getDeclarations(checker.getSymbolAtLocation(specifier))
    .find((d): d is ts.SourceFile & ts.Declaration => ts.isSourceFile(d));
}

/**
 * Convert an absolute `.ts` path into a `res://`-prefixed forward-slash
 * path pointing at the corresponding `.gd` file (`tsToGdPath`, so every
 * layout — separate tree, same dir, `gdSubdir` — agrees with what `convert`
 * writes), taken relative to {@link TransformContext.projectRoot}.
 */
export function computeImportPath(
  targetTsPath: string,
  ctx: TransformContext,
): string | undefined {
  const projectRelative = relative(ctx.tsDir, targetTsPath);
  if (!isOutside(projectRelative)) {
    const targetGdPath = tsToGdPath(targetTsPath, ctx);
    if (ctx.lib) {
      const sourceGdPath = tsToGdPath(ctx.filePath, ctx);
      return toRelativeGdPath(dirname(sourceGdPath), targetGdPath);
    }
    return toResPath(ctx.projectRoot, targetGdPath);
  }

  const realTargetTsPath = realpathSync(targetTsPath);
  for (const pkg of ctx.externalPackages) {
    const packageRelative = relative(pkg.tsDir, realTargetTsPath);
    if (isOutside(packageRelative)) continue;

    const targetGdPath = tsToGdPath(realTargetTsPath, pkg);
    const pathInPackage = relative(pkg.rootDir, targetGdPath);
    if (isOutside(pathInPackage)) return undefined;
    return `res://${[TSTOGD_MODULES_DIR, pkg.mountName, pathInPackage]
      .join('/')
      .replace(/\\/g, '/')}`;
  }

  return undefined;
}

function toResPath(projectRoot: string, gdPath: string): string | undefined {
  const pathFromProject = relative(projectRoot, gdPath);
  if (isOutside(pathFromProject)) return undefined;
  return `res://${pathFromProject.replace(/\\/g, '/')}`;
}

function toRelativeGdPath(fromDir: string, gdPath: string): string {
  const path = relative(fromDir, gdPath).replace(/\\/g, '/');
  return path.startsWith('.') ? path : `./${path}`;
}

function isOutside(pathFromRoot: string): boolean {
  return (
    isAbsolute(pathFromRoot) ||
    pathFromRoot === '..' ||
    pathFromRoot.startsWith('../') ||
    pathFromRoot.startsWith('..\\')
  );
}

// ─── Diagnostic helper ──────────────────────────────────────────

export function diagOf(
  ctx: TransformContext,
  node: ts.Node,
  message: string,
): TransformDiagnostic {
  const { line, character } = ctx.sourceFile.getLineAndCharacterOfPosition(
    node.getStart(ctx.sourceFile),
  );
  return {
    message,
    severity: 'error',
    file: ctx.filePath,
    line: line + 1,
    column: character + 1,
  };
}
