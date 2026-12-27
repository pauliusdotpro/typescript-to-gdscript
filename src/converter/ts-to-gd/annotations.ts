/**
 * TypeScript decorators → GDScript annotations.
 */
import * as ts from '../../typescript/index.ts';
import { isUserDeclared, resolvedDeclarations } from '../common/gd-names.ts';
import { emitLeadingCommentsAt } from './comments.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * A decorator as GDScript spells the annotation.
 *
 * Decorators are bare global function names — e.g. `@onready`, `@tool`,
 * `@export_range(0, 100)`, `@icon("res://x.svg")`. They're declared in
 * `typings/classes/_globals.d.ts` as global decorator functions and
 * emitted verbatim as GDScript annotations. The lone TS-specific quirk
 * is `@exports` (plural) — `export` is a TS reserved word so the
 * plural alias is rewritten to GDScript `@export`.
 *
 * A name GDScript doesn't know is Godot's to report ("Unrecognized
 * annotation"). An expression that is no name at all has nothing to emit.
 */
function annotationText(
  t: TransformerDelegate,
  dec: ts.Decorator,
): string | null {
  const call = ts.isCallExpression(dec.expression) ? dec.expression : null;
  const target = call?.expression ?? dec.expression;
  if (!ts.isIdentifier(target)) {
    t.addDiagnostic(
      dec,
      'error',
      'A decorator is a GDScript annotation, so it must be a plain name ' +
        '(`@onready`, `@export_range(0, 10)`)',
    );
    return null;
  }
  if (isUserDeclared(resolvedDeclarations(t.ctx.checker, target))) {
    t.addDiagnostic(
      dec,
      'error',
      `\`@${target.text}\` is a function of yours, and Godot runs none for a ` +
        'decorator. Call it in a function that runs, such as `_ready()` or ' +
        '`static _static_init()`.',
    );
    return null;
  }
  const name = target.text === 'exports' ? 'export' : target.text;
  const args = call?.arguments.map((a) => t.emitExpression(a)).join(', ');
  return args ? `@${name}(${args})` : `@${name}`;
}

/**
 * Write the annotations of a member, one per line, and return them. A property
 * with accessors is one GDScript `var` but two TypeScript members, each of
 * which may carry decorators: they are taken in source order, a repeated one
 * once (Godot refuses it twice).
 *
 * A comment between decorators stays there: after `@export_group("Movement")`
 * it documents the member. One below the last goes above the annotations in
 * front of it, since Godot reads a member's documentation only from there.
 */
export function emitAnnotations(
  nodes: readonly ts.Node[],
  t: TransformerDelegate,
): string[] {
  const written: string[] = [];
  for (const node of nodes) {
    const pos = t.getLineAndCol(node);
    const decorators = ts.getDecorators(node) ?? [];
    const { text } = t.ctx.sourceFile;
    const lastCommented = decorators
      .slice(0, -1)
      .map((d) => !!ts.getLeadingCommentRanges(text, d.end)?.length)
      .lastIndexOf(true);
    decorators.forEach((dec, i) => {
      if (i === lastCommented + 1) {
        emitLeadingCommentsAt(t, decorators.at(-1)!.end);
      }
      const annotation = annotationText(t, dec);
      const isRepeated =
        nodes.length > 1 && !!annotation && written.includes(annotation);
      if (annotation && !isRepeated) {
        written.push(annotation);
        t.emitter.writeLine(annotation, pos.line, pos.col);
      }
      if (i < decorators.length - 1) emitLeadingCommentsAt(t, dec.end);
    });
  }
  return written;
}

/**
 * True when an omitted type would leave a `var` that Godot refuses to
 * parse rather than one it simply leaves untyped.
 *
 * Exactly one annotation needs the type spelled out: bare `@export`.
 * With no type and no initializer Godot answers `Cannot use simple
 * "@export" annotation with variable without type or initializer,
 * since type can't be inferred`. Everything else is fine untyped —
 * verified against Godot for `@export_range`, `@export_enum`,
 * `@export_file`, `@export_node_path`, `@export_storage` and
 * `@onready`, each of which carries its own type or needs no type at
 * all.
 *
 * `Variant` is what an untyped GDScript variable already is (Godot's
 * own error text for `@export_multiline var x` names the type as
 * "Variant"), so filling it in changes nothing about the program and
 * is not the kind of guess {@link ../../AGENTS.md} rule 10 warns
 * against — it is the only spelling that keeps the file loadable.
 */
export function needsVariantForExport(
  annotations: readonly string[],
  initializer: ts.Expression | undefined,
): boolean {
  return !initializer && annotations.includes('@export');
}
