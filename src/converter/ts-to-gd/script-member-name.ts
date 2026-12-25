import * as ts from '../../typescript/index.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Report a static member whose name GDScript already has a meaning for.
 *
 * `Foo.duplicate()` asks the class `Foo`, which to Godot is an object of its
 * own, a `GDScript` resource. A member of that object wins over a static one
 * of the class, so the line copies the script and never runs the function.
 * `Foo.source_code` reads the source. Godot says nothing.
 */
export function reportScriptMemberName(
  t: TransformerDelegate,
  name: ts.Identifier,
): void {
  if (name.text.startsWith('_')) return;
  if (!t.ctx.registry?.getAllMembers('GDScript').has(name.text)) return;
  t.addDiagnostic(
    name,
    'error',
    `Rename \`${name.text}\`: every script has a member of that name in ` +
      'Godot (`GDScript.' +
      `${name.text}\`), and a static access finds it instead of this one.`,
  );
}

/**
 * Report a top-level name of a module that is also a global function: the
 * module's own code calls it by its bare name, and GDScript takes the global.
 */
export function reportGlobalFunctionName(
  t: TransformerDelegate,
  name: ts.Identifier,
): void {
  if (!t.ctx.registry?.isGlobalFunction(name.text)) return;
  t.addDiagnostic(
    name,
    'error',
    `Rename \`${name.text}\`: GDScript has a global function of that name, ` +
      'and a call in this file would run that one.',
  );
}
