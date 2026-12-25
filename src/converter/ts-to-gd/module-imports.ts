/**
 * References to the members of plain modules (`modules.ts`) in other files.
 *
 * GDScript has no imported functions, so the file gets the declaring script
 * as a constant and each reference goes through it:
 *
 *   import { heal } from './combat'     const _Combat = preload("res://combat.gd")
 *   heal(3);                         →  _Combat.heal(3)
 *
 * A reference is resolved to its declaration, not to the import, which covers
 * renames, re-exports and `import * as Combat` (where the constant has that
 * name). A class reached through such a namespace goes by its `class_name`, or
 * by a constant for its script when it has none. An enum is a type too, so its import becomes a constant of its own
 * and its references stay as written.
 */

import * as ts from '../../typescript/index.ts';
import {
  isAmbient,
  namesFile,
  resolvedDeclarations,
  setScriptNames,
} from '../common/gd-names.ts';
import {
  isAnonymousClassName,
  gdFilenameToAnonymousClassName,
  type TransformContext,
} from '../common/index.ts';
import {
  computeImportPath,
  diagOf,
  resolveImportedFile,
  type ProcessImportsResult,
} from './imports.ts';
import { isModuleFile, moduleDeclaration } from './modules.ts';

/** The name each script goes by in the file being converted. */
export type ModuleNames = ReadonlyMap<ts.SourceFile, string>;

/** The class a file of its own declares, when `name` resolves to one. */
function importedClass(
  checker: ts.TypeChecker,
  name: ts.Node,
): (ts.ClassDeclaration & { name: ts.Identifier }) | undefined {
  return resolvedDeclarations(checker, name).find(
    (d): d is ts.ClassDeclaration & { name: ts.Identifier } =>
      ts.isClassDeclaration(d) &&
      !!d.name &&
      ts.isSourceFile(d.parent) &&
      !isAmbient(d),
  );
}

/** What another file declares and an expression names, if it does. */
function importedMember(
  checker: ts.TypeChecker,
  node: ts.Node,
): (ts.Declaration & { name: ts.Identifier }) | undefined {
  const isName = ts.isIdentifier(node);
  if (
    !isName &&
    !(
      ts.isPropertyAccessExpression(node) && namesFile(checker, node.expression)
    )
  ) {
    return undefined;
  }
  const member =
    moduleDeclaration(checker, isName ? node : node.name) ??
    (isName ? undefined : importedClass(checker, node.name));
  if (!member || member.getSourceFile() === node.getSourceFile()) {
    return undefined;
  }
  // `import { Mode }` declares `Mode` itself.
  return isName && ts.isEnumDeclaration(member) ? undefined : member;
}

/** The GDScript for a name imported from a module, or null for other names. */
export function emitImportedMember(
  ctx: TransformContext,
  modules: ModuleNames,
  node: ts.Identifier | ts.PropertyAccessExpression,
): string | null {
  if (modules.size === 0) return null;
  const member = importedMember(ctx.checker, node);
  const script = member && modules.get(member.getSourceFile());
  if (!script) return null;
  return ts.isClassDeclaration(member)
    ? script
    : `${script}.${member.name.text}`;
}

/** Add the constants for the modules a file uses to its processed imports. */
export function processModuleImports(
  sourceFile: ts.SourceFile,
  ctx: TransformContext,
  imports: ProcessImportsResult,
): ModuleNames {
  const { checker } = ctx;
  const modules = new Map<ts.SourceFile, string>();
  const names = new Set<string>();
  let importsMembers = false;

  const pathOf = (file: ts.SourceFile, node: ts.Node): string | undefined => {
    const path = computeImportPath(file.fileName, ctx);
    if (!path) {
      imports.errors.push(
        diagOf(
          ctx,
          node,
          `\`${file.fileName}\` is outside tsDir and is not a linked tstogd library.`,
        ),
      );
    }
    return path;
  };
  const declare = (file: ts.SourceFile, name: string, node: ts.Node) => {
    modules.set(file, name);
    const resPath = pathOf(file, node);
    if (!resPath) return;
    imports.consts.push(`const ${name} = preload("${resPath}")`);
    imports.importMap.set(name, {
      importedName: name,
      isAnonymous: false,
      resPath,
      node,
    });
  };

  for (const stmt of sourceFile.statements) {
    if (
      !ts.isImportDeclaration(stmt) ||
      ts.isTypeOnlyClause(stmt.importClause)
    ) {
      continue;
    }
    const bindings = stmt.importClause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) {
      const file = resolveImportedFile(stmt.moduleSpecifier, checker);
      importsMembers = true;
      if (file && isModuleFile(file) && !modules.has(file)) {
        declare(file, bindings.name.text, bindings);
      }
      continue;
    }
    for (const element of bindings?.elements ?? []) {
      if (element.isTypeOnly) continue;
      // `export * as Modes from './modes'` on the way here.
      if (namesFile(checker, element.name)) importsMembers = true;
      const member = moduleDeclaration(checker, element.name);
      if (!member) continue;
      importsMembers = true;
      if (!ts.isEnumDeclaration(member)) continue;
      const resPath = pathOf(member.getSourceFile(), element);
      if (!resPath) continue;
      const localName = element.name.text;
      const importedName = member.name.text;
      imports.consts.push(
        `const ${localName} = preload("${resPath}").${importedName}`,
      );
      imports.importMap.set(localName, {
        importedName,
        isAnonymous: false,
        resPath,
        node: element,
      });
    }
  }
  if (!importsMembers) return modules;
  const firstImport = sourceFile.statements.find(ts.isImportDeclaration)!;

  const used = new Map<ts.SourceFile, ts.Declaration>();
  const walkType = (node: ts.Node): void => {
    if (
      ts.isIdentifier(node) &&
      !(ts.isQualifiedName(node.parent) && node.parent.right === node)
    ) {
      names.add(node.text);
    }
    if (ts.isQualifiedName(node) && namesFile(checker, node.left)) {
      const member =
        moduleDeclaration(checker, node.right) ??
        importedClass(checker, node.right);
      if (member) used.set(member.getSourceFile(), member);
    }
    node.forEachChild(walkType);
  };
  const walk = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) names.add(node.text);
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) {
      return walkType(node);
    }
    // An export names a member of this file.
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    const member = importedMember(checker, node);
    if (member) {
      const file = member.getSourceFile();
      if (!used.has(file)) used.set(file, member);
      return;
    }
    if (ts.isIdentifier(node) && namesFile(checker, node)) {
      imports.errors.push(
        diagOf(
          ctx,
          node,
          `\`${node.text}\` is a module, which GDScript has no value for. ` +
            'Name one of its members: ' +
            `\`${node.text}.<name>\`.`,
        ),
      );
    }
    node.forEachChild(walk);
  };
  sourceFile.forEachChild(walk);

  for (const [file, member] of used) {
    if (modules.has(file)) continue;
    if (
      ts.isClassDeclaration(member) &&
      !isAnonymousClassName(member.name!.getText())
    ) {
      // Its `class_name` is global.
      modules.set(file, member.name!.getText());
      continue;
    }
    const base = gdFilenameToAnonymousClassName(
      file.fileName.replace(/\.ts$/, '.gd'),
    );
    const taken = (name: string) =>
      names.has(name) || imports.importMap.has(name);
    let name = base;
    for (let i = 2; taken(name); i++) name = `${base}${i}`;
    declare(file, name, firstImport);
  }
  setScriptNames(sourceFile, modules);
  return modules;
}
