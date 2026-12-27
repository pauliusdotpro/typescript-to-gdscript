/**
 * Calls that Godot can only refuse while the game runs. In a released game it
 * doesn't even do that: the call gives `null` and the function goes on.
 */

import * as ts from '../../../typescript/index.ts';
import { isAmbient } from '../../common/gd-names.ts';
import { effectiveNode } from '../effective-parent.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { calledDeclaration } from '../value-type.ts';
import { targetOf } from './copies.ts';
import { memberName } from './unused.ts';
import {
  builtInOf,
  isUntyped,
  literalNumber,
  literalText,
  methodCall,
  sourceOf,
  typeOf,
  type MethodCall,
} from './values.ts';

/**
 * JavaScript's methods that Godot's types don't have, and what to write. Any
 * other unknown name on an `any` can be the method of an Android or iOS plugin.
 */
const IN_GODOT: Readonly<Record<string, string>> = {
  at: '`list[i]`',
  charAt: '`text[i]`',
  charCodeAt: '`text.unicode_at(i)`',
  concat: '`gd.ops.add(a, b)`',
  endsWith: '`text.ends_with(...)`',
  every: '`list.all(...)`',
  findIndex: '`list.find_custom(...)`',
  flat: 'a loop',
  flatMap: 'a loop',
  forEach: 'a `for...of` loop',
  hasOwnProperty: '`dict.has(...)`',
  includes: '`list.has(...)` or `text.contains(...)`',
  indexOf: '`find(...)`',
  lastIndexOf: '`rfind(...)`',
  padEnd: '`text.rpad(...)`',
  padStart: '`text.lpad(...)`',
  pop: '`list.pop_back()`',
  push: '`list.append(...)`',
  replaceAll: '`text.replace(...)`',
  shift: '`list.pop_front()`',
  some: '`list.any(...)`',
  splice: '`list.insert(...)` and `list.remove_at(...)`',
  startsWith: '`text.begins_with(...)`',
  substring: '`text.substr(from, length)`',
  toFixed: '`String.num(x, digits)`',
  toLowerCase: '`text.to_lower()`',
  toString: '`String(x)`',
  toUpperCase: '`text.to_upper()`',
  trim: '`text.strip_edges()`',
  trimEnd: '`text.strip_edges(false)`',
  trimStart: '`text.strip_edges(true, false)`',
  unshift: '`list.push_front(...)`',
};

export function checkUntypedCall(t: TransformerDelegate, node: ts.Node): void {
  const made = methodCall(node);
  if (!made) return;
  const { owner, method, callee } = made;
  if (!isUntyped(typeOf(t, owner))) {
    checkBuiltInMethod(t, made.call, owner, callee);
    return;
  }
  const inGodot = godotsWord(made);
  if (!inGodot) return;
  t.addDiagnostic(
    callee.name,
    'warning',
    `\`${method}\` is JavaScript's name. Write ${inGodot}. Without a type for ` +
      `\`${sourceOf(owner)}\` only the running game can find the mistake, and a ` +
      'released one goes on without a word.',
  );
}

function godotsWord({ method, args }: MethodCall): string | undefined {
  // Both exist in Godot, on the other type.
  if (method === 'join' && literalText(args[0]) !== null) {
    return "`'-'.join(list)`, on the separator";
  }
  if (method === 'toString' && args.length > 0) {
    return '`String.num_int64(x, 16)`';
  }
  return Object.hasOwn(IN_GODOT, method) ? IN_GODOT[method] : undefined;
}

/** The typings give every value the methods of a dictionary: `list.keys()`. */
function checkBuiltInMethod(
  t: TransformerDelegate,
  call: ts.CallExpression,
  owner: ts.Expression,
  callee: ts.PropertyAccessExpression,
): void {
  const { registry } = t.ctx;
  const method = callee.name.text;
  if (registry?.isConstMethod('Dictionary', method) === undefined) return;
  const type = builtInOf(t, owner);
  if (!type || !registry?.hasClass(type)) return;
  if (registry.isConstMethod(type, method) !== undefined) return;
  const declaration = calledDeclaration(t, call);
  if (!declaration || !isAmbient(declaration)) return;
  t.addDiagnostic(
    callee.name,
    'error',
    `Godot's \`${type}\` has no method \`${method}\`. TypeScript accepts it ` +
      'because every object has the methods of a dictionary here.',
  );
}

/** `x.length` of an `any`: a text has it as a method, an array has `size`. */
export function checkUntypedLength(
  t: TransformerDelegate,
  node: ts.Node,
): void {
  if (
    !ts.isPropertyAccessExpression(node) &&
    !(
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLikeNode(node.argumentExpression)
    )
  ) {
    return;
  }
  if (memberName(t, node) !== 'length') return;
  const outer = effectiveNode(node);
  if (ts.isCallExpression(outer.parent) && outer.parent.expression === outer) {
    return;
  }
  // `list.length = 0`; any other write is to an object with a `length`.
  const write = targetOf(outer.parent);
  if (write && !isEmptied(outer.parent)) return;
  if (!isUntyped(typeOf(t, node.expression))) return;
  const owner = sourceOf(node.expression);
  t.addDiagnostic(
    ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression,
    'warning',
    'Arrays and texts have no number `length` in Godot. Write ' +
      `\`${owner}.size()\` for an array and \`${owner}.length()\` for a text, ` +
      'or give the value a type.',
  );
}

const isEmptied = (node: ts.Node): boolean =>
  ts.isBinaryExpression(node) && literalNumber(node.right) === 0;
