/**
 * Declarations and assignments of locals that don't go out as plain variables:
 * those in a box (`capture-boxes.ts`) and functions that use their own variable
 * (`recursion.ts`).
 */

import * as ts from '../../typescript/index.ts';
import { localName } from './accessor-field.ts';
import { emitBoxedDeclaration } from './capture-boxes.ts';
import { isBoxed } from './captures.ts';
import { emittedType } from './emitted-type.ts';
import { freshName } from './fresh-names.ts';
import { isGdEvalCall, processGdEval } from './gd-helpers.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import type { RecursiveFunction } from './recursion-groups.ts';
import { emitRecursiveFunction } from './recursion.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** False when the variable is an ordinary one. */
export function emitSharedDeclaration(
  t: TransformerDelegate,
  decl: ts.VariableDeclaration,
): boolean {
  const isFunction = emitRecursiveFunction(t, decl, (fn, value) =>
    writeFunction(t, fn, value),
  );
  if (isFunction) return true;
  if (!isBoxed(t, decl.name)) return false;
  const { initializer } = decl;
  emitBoxedDeclaration(
    t,
    decl.name,
    initializer
      ? () => rawValue(t, decl, initializer) ?? t.emitExpression(initializer)
      : null,
  );
  return true;
}

/** False for anything but the assignment of a function to its own variable. */
export function emitSharedAssignment(
  t: TransformerDelegate,
  expr: ts.Expression,
): boolean {
  return emitRecursiveFunction(t, withoutOuterWrappers(expr), (fn, value) =>
    writeFunction(t, fn, value),
  );
}

function writeFunction(
  t: TransformerDelegate,
  { local, site }: RecursiveFunction,
  value: string,
): void {
  const pos = t.getLineAndCol(site);
  if (ts.isBinaryExpression(site)) {
    const target = t.emitExpression(local.name);
    t.emitter.writeLine(`${target} = ${value}`, pos.line, pos.col);
  } else if (isBoxed(t, local.name)) {
    emitBoxedDeclaration(t, local.name, () => value);
  } else {
    const type = emittedType(t, site);
    const hint = type ? `: ${type}` : '';
    t.emitter.writeLine(
      `var ${localName(t, local.name)}${hint} = ${value}`,
      pos.line,
      pos.col,
    );
  }
}

/** The value of `gd.eval` with several lines, in a variable of its own. */
function rawValue(
  t: TransformerDelegate,
  decl: ts.VariableDeclaration,
  initializer: ts.Expression,
): string | null {
  if (!isGdEvalCall(initializer)) return null;
  const lines = processGdEval(t, initializer as ts.CallExpression);
  if (!lines || lines.length < 2) return null;
  const pos = t.getLineAndCol(decl);
  const name = freshName(t, decl, `${decl.name.getText()}_value`);
  const [first, ...rest] = lines;
  for (const line of [`var ${name} = ${first}`, ...rest]) {
    t.emitter.writeLine(line, pos.line, pos.col);
  }
  return name;
}
