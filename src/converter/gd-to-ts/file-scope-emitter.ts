/**
 * File-scope emitters for GD→TS conversion — the symmetric reverse
 * of the TS→GD file-scope lift.
 *
 * GDScript class-body `const` / named `enum` / inner `class`
 * declarations lift OUT of the TS class body into file-scope decls
 * (wrapped in an `export namespace <ClassName> { ... }` pair with the
 * class), giving consumers `Foo.X` resolution via TypeScript's native
 * namespace+class merging. The forward TS→GD pass pulls them back
 * into the class body, so the round-trip stays stable.
 *
 * This module also owns the inner-class emission path
 * (`emitFileScopeClass`), which recurses through nested classes and
 * uses `buildClassScope` / `withClassScope` to isolate each class's
 * member-resolution state.
 */

import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import { type GdToTsContext, implicitBase } from './context.ts';
import { buildClassScope, withClassScope } from './class-scope.ts';
import { emitClassBody } from './class-body.ts';
import { takeCommentLines } from './comments.ts';
import { emitDeclaredType, getAnnotations } from './members.ts';
import { emitExpr } from './expressions.ts';
import { resourcePath } from './script-paths.ts';
import { firstSyntaxChild, typeSourceText } from './syntax-children.ts';
import { sanitizeClassName } from '../../typings/type-mapping.ts';

// ─── extends helpers ─────────────────────────────────────────────

/**
 * Format a raw GD `extends` target for the TypeScript output.
 *
 * GDScript supports two forms:
 *   - `extends Identifier`        → emit identifier verbatim.
 *   - `extends "res://path.gd"`   → no TS-native equivalent; mirror via
 *     `preload(...)` so the TS class still has a constructable base.
 *
 * The extracted-from-AST string keeps the surrounding quotes for the
 * string form, so a leading `"` / `'` is the discriminator.
 */
export function formatExtendsForTs(
  extendsClass: string,
  ctx: GdToTsContext,
): string {
  if (extendsClass.startsWith('"') || extendsClass.startsWith("'")) {
    return `preload(${resourcePath(extendsClass, ctx)})`;
  }
  // GDScript's `Object` is `GodotObject` in the typings, and `extends
  // Object` is an error on the way back to GDScript.
  return sanitizeClassName(extendsClass);
}

// ─── File-scope `const` lift ─────────────────────────────────────

export function emitFileScopeConst(
  node: SyntaxNode,
  ctx: GdToTsContext,
): string {
  const name = node.childForFieldName('name')?.text ?? '';
  const valueNode = node.childForFieldName('value');
  const typeAnnotation = emitDeclaredType(node, ctx);
  const init = valueNode ? ` = ${emitExpr(valueNode, ctx)}` : '';
  return `export const ${name}${typeAnnotation}${init};`;
}

// ─── File-scope `class` lift (GD inner class → TS inner class) ───
//
// A GD inner class becomes a TS file-scope `export class X { ... }`.
// Lifted-namespace members (`const`, named enums, nested inner
// classes) emit ABOVE the class as a paired
// `export namespace X { ... }` — TS's native declaration merging then
// gives `X.Y` access at any depth.
//
// When a GD class has no explicit `extends`, the output uses
// `extends RefCounted` — Godot's implicit base. Surfacing it
// explicitly keeps the generated `.d.ts` typings accurate (otherwise
// consumers would lose access to `RefCounted`'s methods).

export function emitFileScopeClass(
  node: SyntaxNode,
  ctx: GdToTsContext,
  isAbstractFromParent = false,
): string {
  const className = node.childForFieldName('name')?.text ?? 'InnerClass';
  const annotations = getAnnotations(node);
  const isAbstract =
    isAbstractFromParent || annotations.some((ann) => ann.text === '@abstract');

  const bodyNode = node.childForFieldName('body');
  const bodyStatements = bodyNode?.namedChildren ?? [];

  // `class A extends B:` or an `extends B` of its own in the body.
  const extendsClass = readExtends([...node.namedChildren, ...bodyStatements]);

  // Build the class's scope from its body. Scope is immutable
  // afterward. Pairs with the `try/finally`
  // inside `withClassScope` so exceptions during body emission can't
  // leak scope state into sibling classes.
  const scope = buildClassScope(className, bodyStatements, extendsClass, ctx);

  const { classComments, memberLines, namespaceLines } = withClassScope(
    ctx,
    scope,
    () => emitClassBody(bodyStatements, ctx, { spaced: false }),
  );
  // A comment behind `class A:` or its `extends`.
  classComments.unshift(
    ...takeCommentLines(
      node.startIndex,
      bodyNode?.startIndex ?? node.endIndex,
      ctx,
      '',
    ),
  );

  // Inner classes with no explicit `extends` default to `RefCounted`
  // in Godot — surface that explicitly in TS so the generated typings
  // carry the correct base-class member set.
  const resolvedExtends = implicitBase(extendsClass);
  const extendsClause = ` extends ${formatExtendsForTs(resolvedExtends, ctx)}`;
  const abstractKeyword = isAbstract ? 'abstract ' : '';
  const body = memberLines.join('\n').replace(/\n+$/, '');
  const classDecl =
    body.length === 0
      ? `export ${abstractKeyword}class ${className}${extendsClause} {}`
      : `export ${abstractKeyword}class ${className}${extendsClause} {\n${body}\n}`;

  // If anything lifted into the namespace, emit it ABOVE the class.
  // The TS namespace+class pattern merges declarations — namespace
  // members appear as static members of the class.
  const namespace =
    namespaceLines.length === 0
      ? []
      : [
          `export namespace ${className} {`,
          ...indentLines(namespaceLines),
          '}',
        ];
  return [...namespace, ...classComments, classDecl].join('\n');
}

/** Two spaces in front of every line; a line may hold several. */
export function indentLines(lines: readonly string[]): string[] {
  return lines.map((line) => line.replace(/^(?=.)/gm, '  '));
}

/** The raw target of the `extends` among a class's statements, `''` if none. */
export function readExtends(statements: readonly SyntaxNode[]): string {
  for (const statement of statements) {
    if (statement.type === SyntaxType.ClassNameStatement) {
      // `class_name A extends B` on one line: a child of the first statement.
      const inline = readExtends(statement.namedChildren);
      if (inline) return inline;
    }
    if (statement.type !== SyntaxType.ExtendsStatement) continue;
    const typeNode = firstSyntaxChild(statement);
    if (!typeNode) continue;
    return typeNode.type === SyntaxType.Type
      ? typeSourceText(firstSyntaxChild(typeNode) ?? typeNode)
      : typeSourceText(typeNode);
  }
  return '';
}
