/** Names that only look like the engine's. */

import * as ts from '../../../typescript/index.ts';
import { engineBaseOf } from '../string-names.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { isUntyped } from './values.ts';

/** `_Ready` and `_enterTree` are methods of your own that Godot never calls. */
export function checkCallbackName(t: TransformerDelegate, node: ts.Node): void {
  if (!ts.isMethodDeclaration(node) || !ts.isIdentifier(node.name)) return;
  const name = node.name.text;
  if (!name.startsWith('_') || !ts.isClassLikeDeclaration(node.parent)) return;
  const base = engineBaseOf(t, node.parent);
  const callbacks = base && t.ctx.registry?.getVirtualMethods(base);
  if (!callbacks || callbacks.has(name)) return;
  const meant = [...callbacks].find((callback) => isMisspelled(name, callback));
  if (!meant || isCalled(t, name)) return;
  t.addDiagnostic(
    node.name,
    'warning',
    `Godot never calls \`${name}\`: its callback is \`${meant}\`. Rename the ` +
      'method, or give it a name that is less alike.',
  );
}

/** Every value has one in JavaScript; in a dictionary it is one more key. */
export function checkPrototype(t: TransformerDelegate, node: ts.Node): void {
  const name =
    ts.isPropertyAccessExpression(node) || ts.isPropertyAssignment(node)
      ? node.name
      : null;
  if (!name || ts.isComputedPropertyName(name)) return;
  if (!('text' in name) || name.text !== '__proto__') return;
  t.addDiagnostic(
    name,
    'error',
    '`__proto__` means nothing in Godot: an object inherits only from its ' +
      'class. Extend a class, or copy the values with `dict.merged(other)`.',
  );
}

/** `const o: any = new Object(); o.a = 1`: an engine object takes no new keys. */
export function checkNewObject(t: TransformerDelegate, node: ts.Node): void {
  if (!ts.isNewExpression(node) || !ts.isIdentifier(node.expression)) return;
  if (node.expression.text !== 'Object') return;
  const expected = t.ctx.checker.getContextualType(node);
  if (!expected || !isUntyped(expected)) return;
  t.addDiagnostic(
    node,
    'warning',
    "`new Object()` makes Godot's `Object`, which takes no new properties and " +
      'has to be freed. Write `{}` for a dictionary.',
  );
}

const plain = (name: string): string => name.replaceAll('_', '').toLowerCase();

/** Other capitals or underscores, or one wrong letter in a long name. */
function isMisspelled(name: string, meant: string): boolean {
  return (
    plain(name) === plain(meant) || (meant.length > 7 && isOneOff(name, meant))
  );
}

/** One letter too many, missing or wrong, or two swapped. */
function isOneOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  const restA = a.slice(start);
  const restB = b.slice(start);
  return (
    restA.slice(1) === restB ||
    restA === restB.slice(1) ||
    restA.slice(1) === restB.slice(1) ||
    (restA.slice(2) === restB.slice(2) &&
      restA[0] === restB[1] &&
      restA[1] === restB[0])
  );
}

/** Code that calls the method itself knows the name. */
const isCalled = (t: TransformerDelegate, name: string): boolean =>
  t.ctx.sourceFile.text.includes(`.${name}`);
