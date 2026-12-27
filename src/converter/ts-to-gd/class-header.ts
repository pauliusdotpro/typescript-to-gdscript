/**
 * The head of a script: annotations, `class_name`, `extends` and the constants
 * for imported scripts.
 */
import * as ts from '../../typescript/index.ts';
import { gdHeritageText, renamedAwayBaseError } from '../common/gd-names.ts';
import { isAnonymousClassName } from '../common/index.ts';
import { emitAnnotations } from './annotations.ts';
import type { ImportEntry } from './imports.ts';
import { selfConstantLine } from './self-constant.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Context values `emitClassHeader` needs from the transformer.
 * Passed explicitly instead of reaching into private fields so the
 * dependency surface is visible at the call site.
 */
export interface ClassHeaderCtx {
  importMap: Map<string, ImportEntry>;
  liftedNames: Set<string>;
  importConsts: string[];
}

// ---- Class Header (extends + class_name + import consts) ----
//
// Emitted once, at the top of the GD output, regardless of where the
// class declaration sits in the TS source. Returns the resolved
// class name so the caller can update `_currentClassName` — used by
// downstream type lookups (e.g. `Foo.X` qualifier resolution).

export function emitClassHeader(
  node: ts.ClassDeclaration,
  t: TransformerDelegate,
  ctx: ClassHeaderCtx,
): string {
  const pos = t.getLineAndCol(node);

  // Class-level decorators (e.g. `@tool`, `@icon("res://x.svg")`) emit
  // as GDScript class-level annotations BEFORE `extends` / `class_name`.
  // Mirror of the GD→TS direction, where root-level annotations above
  // the header are pulled into TS class-decorator position.
  emitAnnotations([node], t);

  // abstract class -> @abstract annotation before extends/class_name
  const isAbstract = node.modifiers?.some(
    (m) => m.kind === ts.SyntaxKind.AbstractKeyword,
  );
  if (isAbstract) {
    t.emitter.writeLine('@abstract', pos.line, pos.col);
  }

  // `class_name` comes BEFORE `extends`, the order Godot's own
  // GDScript style guide prescribes (`@tool`/`@icon` → `class_name` →
  // `extends` → doc comment). Godot accepts either order.
  //
  // class_name emission rules under the naming convention:
  //   - `_FilenameInUpperCamel`  → anonymous; do NOT emit `class_name`
  //   - everything else          → emit `class_name <name>` verbatim
  //
  // `G_` is the one-way escape applied during GD→TS conversion as a
  // fallback for the rare GD `class_name _Foo` that would otherwise
  // collide with the anonymous-class convention on the TS side. It
  // is NOT undone on TS→GD — once the user has `G_Foo` in their TS
  // source, that becomes the canonical name everywhere (the emitted
  // GD has `class_name G_Foo`). Treating it as a normal identifier
  // keeps the round-trip predictable: whatever TS shows is what the
  // user reads in the .gd file too.
  const className = node.name?.getText() ?? '';
  if (className && !isAnonymousClassName(className)) {
    t.emitter.writeLine(`class_name ${className}`, pos.line, pos.col);
  }

  // extends — rewritten to `extends "res://…"` when the base type
  // resolves to an imported anonymous class (which has no
  // `class_name`, so a string-literal path is the only valid form).
  // For non-anonymous and same-file extends, emit the bare identifier.
  //
  // When no `extends` clause is present, GDScript silently defaults to
  // `RefCounted`. That works but is implicit — flag as a `type-error`
  // so editors/lint surface a nudge toward explicit declaration
  // without blocking GD output.
  let hasExtends = false;
  if (node.heritageClauses) {
    for (const clause of node.heritageClauses) {
      if (
        clause.token === ts.SyntaxKind.ExtendsKeyword &&
        clause.types.length > 0
      ) {
        hasExtends = true;
        const baseType = clause.types[0]!;
        const expr = ts.getHeritageBase(baseType) as ts.Expression;
        // `extends preload("res://some.gd")` → `extends "res://some.gd"`.
        // GDScript supports a string-literal extends form for extending
        // a script by file path (used for anonymous scripts that don't
        // declare `class_name`). The TS-side mirror is `preload(...)`.
        let extendsClause: string;
        if (
          ts.isCallExpression(expr) &&
          ts.isIdentifier(expr.expression) &&
          expr.expression.text === 'preload' &&
          expr.arguments.length >= 1 &&
          ts.isStringLiteralLikeNode(expr.arguments[0]!)
        ) {
          const path = (expr.arguments[0] as ts.StringLiteralLikeNode).text;
          extendsClause = `extends "${path}"`;
        } else {
          const renamedAway = renamedAwayBaseError(t.ctx.checker, expr);
          if (renamedAway) t.addDiagnostic(expr, 'error', renamedAway);
          const baseText = gdHeritageText(t.ctx.checker, expr);
          const importedAnon = ctx.importMap.get(baseText);
          extendsClause =
            importedAnon && importedAnon.isAnonymous
              ? `extends "${importedAnon.resPath}"`
              : `extends ${baseText}`;
        }
        t.emitter.writeLine(extendsClause, pos.line, pos.col);
      }
    }
  }
  if (!hasExtends) {
    t.addDiagnostic(
      node.name ?? node,
      'type-error',
      'Class has no `extends` clause. GDScript defaults to `RefCounted` — ' +
        'declare `extends RefCounted` explicitly.',
    );
  }

  const self = selfConstantLine(t, className);
  if (self) ctx.importConsts.push(self);
  // `const X = preload("res://…")` lines for renamed and anonymous
  // imports. Emitted between `class_name`/`extends` and the class
  // body — the conventional spot for top-level `const` in GDScript.
  if (ctx.importConsts.length > 0) {
    t.emitter.writeEmptyLine();
    for (const line of ctx.importConsts) {
      t.emitter.writeLine(line, pos.line, pos.col);
    }
  }

  // Hard-error any class field/method whose name collides with
  // either an imported local (renamed/anonymous class import) OR a
  // file-scope lift (`const`/`enum`/`class`/namespace export). All
  // of these become same-scope members in the emitted GD class, so
  // a name clash there isn't recoverable. Anchor the diagnostic at
  // the offending field's source location so the IDE highlight is
  // accurate.
  for (const member of node.members) {
    if (
      (ts.isPropertyDeclaration(member) || ts.isMethodDeclaration(member)) &&
      member.name &&
      ts.isIdentifier(member.name)
    ) {
      const name = member.name.text;
      if (ctx.importMap.has(name)) {
        t.addDiagnostic(
          member.name,
          'error',
          `Field/method name "${name}" conflicts with an imported class of the same name. Rename the field or the import alias.`,
        );
      } else if (ctx.liftedNames.has(name)) {
        t.addDiagnostic(
          member.name,
          'error',
          `Field/method name "${name}" conflicts with a file-scope declaration of that name. What the namespace of the class exports becomes a member of the same script. Rename one of them.`,
        );
      }
    }
  }

  return className;
}
