/**
 * Lambdas in the default of a parameter, and a mistake of Godot (4.8) with them.
 *
 * It reads the body of such a lambda later, with the next variable it comes to.
 * Without one behind the function, that is the first variable of the next class
 * in the file, and `self` or a function of the script is looked up in there:
 * 'Function "k()" not found in base self'. So the class gets a variable at its end.
 */
import * as ts from '../../typescript/index.ts';
import { classesAbove, isScriptClass } from './class-chain.ts';
import type { TransformerDelegate } from './transformer-types.ts';

const functions = new WeakMap<TransformerDelegate, Set<ts.Node>>();

/** Remember the function when this default has a lambda that needs its class. */
export function noteDefault(
  t: TransformerDelegate,
  param: ts.ParameterDeclaration,
  value: string,
): void {
  // The lines of a longer one are not in the text yet.
  if (!/\bfunc\(/.test(value) || !/\0|\bself\b|\b_\w+\(/.test(value)) return;
  let noted = functions.get(t);
  if (!noted) functions.set(t, (noted = new Set()));
  noted.add(param.parent);
}

/** `_2` for what a class of its own has as well as its parent, or nothing. */
export function levelSuffix(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration | undefined,
): string {
  const above = cls ? classesAbove(t.ctx, cls).filter(isScriptClass).length : 0;
  return above > 0 ? `_${above + 1}` : '';
}

/** The variable, when no other one stands behind the last such function. */
export function emitEndOfClass(
  t: TransformerDelegate,
  cls: ts.ClassDeclaration,
  members: readonly { node: ts.Node; isVariable: boolean }[],
): void {
  const noted = functions.get(t);
  if (!noted || !hasOtherClass(t.ctx.sourceFile, cls)) return;
  const last = members.map(({ node }) => noted.has(node)).lastIndexOf(true);
  if (last < 0 || members.slice(last).some((m) => m.isVariable)) return;
  const name = t.generated.freeName(t, cls, `_end${levelSuffix(t, cls)}`);
  const { line, col } = t.getLineAndCol(cls);
  t.emitter.writeEmptyLine();
  t.emitter.writeLine(
    `var ${name} # Else Godot takes a lambda in a default value for one of the next class.`,
    line,
    col,
  );
}

function hasOtherClass(file: ts.SourceFile, cls: ts.Node): boolean {
  const visit = (node: ts.Node): boolean =>
    (ts.isClassLikeDeclaration(node) && node !== cls) ||
    !!node.forEachChild(visit);
  return visit(file);
}
