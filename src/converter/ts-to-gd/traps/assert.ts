/** Godot leaves `assert(...)` out of a released game, with all that is in it. */

import * as ts from '../../../typescript/index.ts';
import { gdClassSpelling, isAmbient } from '../../common/gd-names.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { calledDeclaration } from '../value-type.ts';
import { targetOf } from './copies.ts';
import {
  builtInOf,
  isInlineFunction,
  methodCall,
  partsOf,
  sourceOf,
  typeOf,
} from './values.ts';

export function checkAssert(t: TransformerDelegate, node: ts.Node): void {
  if (!ts.isCallExpression(node)) return;
  const { expression: callee, arguments: args } = node;
  if (!ts.isIdentifier(callee) || callee.text !== 'assert' || !args[0]) return;
  const declaration = calledDeclaration(t, node);
  if (declaration && !isAmbient(declaration)) return;
  const effect = effectIn(t, args[0], new Set());
  if (!effect) return;
  t.addDiagnostic(
    node,
    'warning',
    `Godot leaves \`assert\` out of a released game, so \`${sourceOf(effect)}\` ` +
      'does not run there. Do it on a line of its own, and assert its result.',
  );
}

/** The first thing in `node` that does more than compute a value. */
function effectIn(
  t: TransformerDelegate,
  node: ts.Node,
  seen: Set<ts.Node>,
): ts.Node | null {
  let found: ts.Node | null = null;
  const visit = (at: ts.Node): void => {
    if (found || isInlineFunction(at) || ts.isTypeNode(at)) return;
    if (ts.isAwaitExpression(at)) found = at;
    else if (writesMember(at)) found = at;
    else if (ts.isCallExpression(at) && doesSomething(t, at, seen)) found = at;
    else at.forEachChild(visit);
  };
  visit(node);
  return found;
}

/** A write to a local variable ends with its function. */
function writesMember(node: ts.Node): boolean {
  const target = targetOf(node);
  return !!target && !ts.isIdentifier(target);
}

function doesSomething(
  t: TransformerDelegate,
  call: ts.CallExpression,
  seen: Set<ts.Node>,
): boolean {
  const declaration = calledDeclaration(t, call);
  if (declaration && !isAmbient(declaration)) {
    const { body } = declaration as ts.FunctionLikeDeclaration;
    if (!body || seen.has(body)) return false;
    seen.add(body);
    return effectIn(t, body, seen) !== null;
  }
  return changesEngineObject(t, call);
}

/** `is_connected`, `has_node`: some that only answer are not marked as such. */
const ONLY_ANSWERS = /^(is|has|get|can|find)_|exists$/;

function changesEngineObject(
  t: TransformerDelegate,
  call: ts.CallExpression,
): boolean {
  const { registry } = t.ctx;
  const made = methodCall(call);
  if (!made || ONLY_ANSWERS.test(made.method)) return false;
  const builtIn = builtInOf(t, made.owner);
  // A list made in the same function may be changed there.
  if (builtIn) {
    return (
      !ts.isIdentifier(made.base) &&
      registry?.isConstMethod(builtIn, made.method) === false
    );
  }
  const [type] = partsOf(typeOf(t, made.owner));
  const symbol = type?.getSymbol();
  if (!symbol) return false;
  const name = gdClassSpelling(symbol.name, ts.getDeclarations(symbol));
  return registry?.isConstMethod(name, made.method) === false;
}
