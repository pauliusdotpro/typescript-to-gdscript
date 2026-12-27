import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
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

/** `abs(x)` and `Vector2i(x, y)` are Godot's, whatever the script has. */
export function isBuiltinCall(t: TransformerDelegate, name: string): boolean {
  const { registry } = t.ctx;
  return !!registry?.isGlobalFunction(name) || !!registry?.isConstructor(name);
}

/**
 * Report a function of a module that has the name of a global function or of a
 * value type, when the module's own code calls it: that goes by the bare name.
 */
export function reportBuiltinName(
  t: TransformerDelegate,
  name: ts.Identifier,
): void {
  if (!isBuiltinCall(t, name.text)) return;
  const { checker, sourceFile } = t.ctx;
  const isCalled = (node: ts.Node): boolean =>
    (ts.isCallExpression(node) &&
      node.expression.getText() === name.text &&
      resolvedDeclarations(checker, node.expression).includes(
        name.parent as ts.Declaration,
      )) ||
    !!node.forEachChild(isCalled);
  if (!isCalled(sourceFile)) return;
  t.addDiagnostic(
    name,
    'error',
    t.ctx.registry?.isGlobalFunction(name.text)
      ? `Rename \`${name.text}\`: GDScript has a global function of that name, ` +
          'and a call in this file would run that one.'
      : `Rename \`${name.text}\`: it is a type of Godot, and a call in this ` +
          'file would make a value of that type.',
  );
}
