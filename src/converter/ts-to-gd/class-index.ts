/**
 * `[key: string]: T` in a class. By name, GDScript reaches the members the class
 * declares, and no others: a write to a new one stops the function in the editor
 * and is skipped in an exported game.
 */
import * as ts from '../../typescript/index.ts';
import { isAssignmentTarget } from './access-rewrite.ts';
import { classesAbove, isScriptClass, type Program } from './class-chain.ts';
import type { TransformerDelegate } from './transformer-types.ts';

const INSTEAD =
  'Keep such values in a field of their own: `values: Dictionary<string, …> = ' +
  '{}`.';

function hasIndexSignature(at: Program, cls: ts.ClassLikeDeclaration): boolean {
  // The typings of a scene have one for its nodes.
  return [cls, ...classesAbove(at, cls)]
    .filter(isScriptClass)
    .some((c) => c.members.some((m) => ts.isIndexSignatureDeclaration(m)));
}

/** Report `this.x` / `this['x']` / `this[key]` that only the signature allows. */
export function checkClassIndex(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression | ts.ElementAccessExpression,
): void {
  const { checker } = t.ctx;
  const written = checker.getTypeAtLocation(node.expression);
  const type = written.isUnionType()
    ? checker.getNonNullableType(written)
    : written;
  const cls = ts
    .getDeclarations(type.getSymbol())
    .find(ts.isClassLikeDeclaration);
  if (!cls || !hasIndexSignature(t.ctx, cls)) return;
  const names: string[] = [];
  if (ts.isPropertyAccessExpression(node)) {
    names.push(node.name.text);
  } else {
    const key = checker.getTypeAtLocation(node.argumentExpression);
    const parts = key.isUnionType() ? key.getTypes() : [key];
    for (const part of parts) {
      if (part.isStringLiteralType()) names.push(part.value);
    }
    if (names.length < parts.length) {
      if (!isAssignmentTarget(node)) return;
      t.addDiagnostic(
        node,
        'warning',
        'GDScript only writes members by name that the class declares. Any ' +
          `other name is an error, and in an exported game nothing. ${INSTEAD}`,
      );
      return;
    }
  }
  const missing = names.find((name) => !type.getProperty(name));
  if (missing === undefined) return;
  t.addDiagnostic(
    node,
    'error',
    `\`${cls.name?.text ?? 'The class'}\` declares no \`${missing}\`, and an ` +
      `index signature adds nothing to an object in GDScript. ${INSTEAD}`,
  );
}
