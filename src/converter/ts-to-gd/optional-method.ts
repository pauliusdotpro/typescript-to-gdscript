/**
 * `hook?(): void` in a class: a method that may not be there. Nothing is, until
 * a child writes it or the code stores a function in it.
 *
 * Where no class of the project writes it, it goes out as a variable that
 * starts at `null`. Where one does, Godot can't have both, so nothing goes out,
 * and every use asks the object by name: `get("hook")` gives the method or
 * `null`.
 */
import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { isAssignmentTarget } from './access-rewrite.ts';
import {
  classesAbove,
  ownMembers,
  subclassesOf,
  type Program,
} from './class-chain.ts';
import { isStaticMember } from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';

export function isOptionalMethod(d: ts.Node): boolean {
  return (
    ts.isMethodDeclaration(d) &&
    !d.body &&
    d.postfixToken?.kind === ts.SyntaxKind.QuestionToken &&
    ts.isClassLikeDeclaration(d.parent) &&
    !d.getSourceFile().isDeclarationFile
  );
}

function isWrittenByChild(at: Program, d: ts.MethodDeclaration): boolean {
  const name = d.name.getText();
  return subclassesOf(at, d.parent).some((sub) =>
    ownMembers(sub, name, isStaticMember(d)).some(
      (m) => ts.isMethodDeclaration(m) && !!m.body,
    ),
  );
}

export function emitOptionalMethod(
  t: TransformerDelegate,
  node: ts.MethodDeclaration,
): void {
  const name = node.name.getText();
  const cls = node.parent as ts.ClassLikeDeclaration;
  const isStatic = isStaticMember(node);
  if (
    isWrittenByChild(t.ctx, node) ||
    classesAbove(t.ctx, cls).some(
      (c) => ownMembers(c, name, isStatic).length > 0,
    )
  ) {
    return;
  }
  const pos = t.getLineAndCol(node);
  t.emitter.writeLine(
    `${isStatic ? 'static ' : ''}var ${name} = null`,
    pos.line,
    pos.col,
  );
}

/** How a use of an optional method is written, or null for any other member. */
export function optionalMethodAccess(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression,
): 'variable' | 'by name' | null {
  if (node.expression.kind === ts.SyntaxKind.SuperKeyword) return null;
  const d = resolvedDeclarations(t.ctx.checker, node.name).find(
    isOptionalMethod,
  ) as ts.MethodDeclaration | undefined;
  if (!d) return null;
  if (!isWrittenByChild(t.ctx, d)) return 'variable';
  if (isAssignmentTarget(node)) {
    t.addDiagnostic(
      node,
      'error',
      `\`${node.name.text}\` is a method in a child class, and GDScript can't ` +
        'replace a method. Declare a field that holds the function instead: ' +
        `\`${node.name.text}: (() => void) | null = null\`.`,
    );
  }
  return 'by name';
}
