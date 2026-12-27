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
  type TransformContext,
} from '../common/index.ts';
import {
  constantName,
  constantsAbove,
  constantTarget,
  loadedForEffects,
  sortConstants,
} from './import-constants.ts';
import {
  computeImportPath,
  diagOf,
  resolveImportedFile,
  type ProcessImportsResult,
} from './imports.ts';
import { DEFAULT_NAME, importedDefault } from './module-default.ts';
import { hasEffects } from './module-effects.ts';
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

interface ImportedMember {
  /** The file that declares it. */
  file: ts.SourceFile;
  /** Its name there, null for the class the script is. */
  name: string | null;
  className?: string;
}

/** What another file declares and an expression names, if it does. */
function importedMember(
  checker: ts.TypeChecker,
  node: ts.Node,
): ImportedMember | undefined {
  const isName = ts.isIdentifier(node);
  if (
    !isName &&
    !(
      ts.isPropertyAccessExpression(node) && namesFile(checker, node.expression)
    )
  ) {
    return undefined;
  }
  const value = importedDefault(checker, node);
  if (value) return { file: value.getSourceFile(), name: DEFAULT_NAME };
  const member =
    moduleDeclaration(checker, isName ? node : node.name) ??
    (isName ? undefined : importedClass(checker, node.name));
  const file = member?.getSourceFile();
  if (!member || !file || file === node.getSourceFile()) return undefined;
  // `import { Mode }` declares `Mode` itself.
  if (isName && ts.isEnumDeclaration(member)) return undefined;
  const { text } = member.name;
  return ts.isClassDeclaration(member)
    ? { file, name: null, className: text }
    : { file, name: text };
}

/** The GDScript for a name imported from a module, or null for other names. */
export function emitImportedMember(
  ctx: TransformContext,
  modules: ModuleNames,
  node: ts.Identifier | ts.PropertyAccessExpression,
): string | null {
  if (modules.size === 0) return null;
  const member = importedMember(ctx.checker, node);
  const script = member && modules.get(member.file);
  if (!script) return null;
  return member.name === null ? script : `${script}.${member.name}`;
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
  const above = constantsAbove(ctx, sourceFile);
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

  const freeName = (file: ts.SourceFile): string => {
    const base = constantName(file);
    let name = base;
    for (
      let i = 2;
      names.has(name) || imports.importMap.has(name) || above.has(name);
      i++
    ) {
      name = `${base}${i}`;
    }
    return name;
  };
  // `import defer * as M` waits for the first use, and a script doesn't.
  const reportDeferred = (file: ts.SourceFile, stmt: ts.ImportDeclaration) => {
    const phase = stmt.importClause?.phaseModifier;
    if (phase !== ts.SyntaxKind.DeferKeyword || !hasEffects(ctx, file)) return;
    imports.errors.push(
      diagOf(
        ctx,
        stmt,
        'Godot loads the file together with this one, so what it does runs at ' +
          'once, not at the first use. Import it without `defer`, and put that ' +
          'code into a function you call.',
      ),
    );
  };
  const finish = () => {
    for (const { file, stmt } of loadedForEffects(ctx, sourceFile)) {
      const path = computeImportPath(file.fileName, ctx);
      const isLoaded = imports.consts.some((c) => c.includes(`"${path}"`));
      if (!isLoaded) declare(file, freeName(file), stmt);
    }
    // The child of a class with the same constant has it already.
    const kept = imports.consts.filter((line) => {
      const name = /^const (\w+)/.exec(line)![1]!;
      const node = imports.importMap.get(name)?.node;
      if (!node || !ts.isImportSpecifier(node) || !above.has(name)) return true;
      return above.get(name) !== constantTarget(checker, node.name);
    });
    sortConstants(ctx, sourceFile, kept);
    imports.consts.splice(0, Infinity, ...kept);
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
      if (file) reportDeferred(file, stmt);
      if (file && isModuleFile(file) && !modules.has(file)) {
        // Its uses go by the script, whatever that is called.
        const { text } = bindings.name;
        declare(file, above.has(text) ? freeName(file) : text, bindings);
      }
      continue;
    }
    for (const element of bindings?.elements ?? []) {
      if (element.isTypeOnly) continue;
      // `export * as Modes from './modes'` on the way here.
      if (namesFile(checker, element.name)) importsMembers = true;
      const member = moduleDeclaration(checker, element.name);
      if (!member && !importedDefault(checker, element.name)) continue;
      importsMembers = true;
      if (!member) continue;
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
  if (!importsMembers) {
    finish();
    return modules;
  }
  const firstImport = sourceFile.statements.find(ts.isImportDeclaration)!;

  const used = new Map<ts.SourceFile, ImportedMember>();
  const use = (member: ImportedMember) => {
    if (!used.has(member.file)) used.set(member.file, member);
  };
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
      if (member) {
        const isClass = ts.isClassDeclaration(member);
        use({
          file: member.getSourceFile(),
          name: isClass ? null : member.name.text,
          className: isClass ? member.name.text : undefined,
        });
      }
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
    if (member) return use(member);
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
    const { className } = member;
    if (className !== undefined && !isAnonymousClassName(className)) {
      // Its `class_name` is global.
      modules.set(file, className);
      continue;
    }
    declare(file, freeName(file), firstImport);
  }
  finish();
  setScriptNames(sourceFile, modules);
  return modules;
}
