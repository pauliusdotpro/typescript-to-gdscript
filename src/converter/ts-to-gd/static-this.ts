/**
 * `this` in a static member.
 *
 * TypeScript means the class the member was called on: in `B.make()`, with
 * `make` inherited from `A`, `this` is `B`. A GDScript `static func` has no
 * receiver, so the class it is written in is all there is to emit
 * (`own-class-ref.ts`). The two part only when there is a subclass, and for
 * `this.member` only when that subclass has a `member` of its own.
 */

import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { isAssignmentTarget } from './access-rewrite.ts';
import { scriptClasses, subclassesOf, type Program } from './class-chain.ts';
import {
  getEnclosingClass,
  isStaticContext,
  isStaticMember,
} from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** Report a static `this` that means another class when a subclass is used. */
export function checkStaticThis(t: TransformerDelegate, node: ts.Node): void {
  if (node.kind !== ts.SyntaxKind.ThisKeyword || !isStaticContext(node)) return;
  const cls = getEnclosingClass(node);
  if (!cls?.name) return;
  const parent = node.parent;
  const member =
    ts.isPropertyAccessExpression(parent) && parent.expression === node
      ? parent.name.text
      : undefined;

  for (const sub of subclassesOf(t.ctx, cls)) {
    const differs =
      member === undefined ||
      sub.members.some(
        (m) =>
          isStaticMember(m) && ts.getNameOfDeclaration(m)?.getText() === member,
      );
    if (!differs) continue;
    const own = cls.name.text;
    const text = member ? `this.${member}` : 'this';
    const inGd = member ? `${own}.${member}` : own;
    t.addDiagnostic(
      node,
      'error',
      `\`${text}\` in a static member is the class it was called on, which ` +
        `can be \`${sub.name?.text ?? 'a subclass'}\`. A GDScript static ` +
        `function doesn't know that class. Write \`${inGd}\` to mean ` +
        `\`${own}\`, or pass the class as an argument.`,
    );
    return;
  }
}

/**
 * Report an assignment to a static field through a class that inherits it.
 * JavaScript gives that class a field of its own; GDScript has one variable for
 * all of them.
 */
export function checkStaticWrite(t: TransformerDelegate, node: ts.Node): void {
  if (!ts.isPropertyAccessExpression(node) || !isAssignmentTarget(node)) return;
  const [field] = resolvedDeclarations(t.ctx.checker, node.name);
  if (!field || !ts.isPropertyDeclaration(field) || !isStaticMember(field)) {
    return;
  }
  const owner = field.parent as ts.ClassLikeDeclaration;
  const object = node.expression;
  const isThis = object.kind === ts.SyntaxKind.ThisKeyword;
  const through = isThis
    ? getEnclosingClass(node)
    : resolvedDeclarations(t.ctx.checker, object).find(
        ts.isClassLikeDeclaration,
      );
  // A static function may run for a class below, and so may a variable hold one.
  const mayBeBelow =
    !through || (isThis && isCalledThroughChild(t, node, through));
  const below = mayBeBelow
    ? subclassesOf(t.ctx, through ?? owner)[0]
    : undefined;
  if (!below && (!through || through === owner)) return;
  const own = owner.name?.text ?? 'the parent';
  const other = (through === owner ? below : (through ?? below))?.name?.text;
  const name = node.name.text;
  t.addDiagnostic(
    node,
    'error',
    `\`${name}\` is a static field of \`${own}\`. TypeScript gives ` +
      `\`${other ?? 'the child class'}\` one of its own here, and in GDScript ` +
      `both share it. Write \`${own}.${name}\` to change that one.`,
  );
}

/** True when the static function around `node` is called on another class. */
function isCalledThroughChild(
  t: { readonly ctx: Program },
  node: ts.Node,
  owner: ts.ClassLikeDeclaration,
  seen = new Set<ts.Node>(),
): boolean {
  const member = ts.findAncestor(
    node,
    (n): n is ts.ClassElement => n.parent === owner,
  );
  const name = member && ts.getNameOfDeclaration(member)?.getText();
  // An initializer runs once, for the class itself.
  if (!name || ts.isPropertyDeclaration(member) || seen.has(member)) {
    return false;
  }
  seen.add(member);
  if (subclassesOf(t.ctx, owner).length === 0) return false;
  const isUse = (n: ts.Node): boolean => {
    if (
      ts.isPropertyAccessExpression(n) &&
      n.name.text === name &&
      resolvedDeclarations(t.ctx.checker, n.name).includes(member)
    ) {
      const object = n.expression;
      const cls =
        object.kind === ts.SyntaxKind.ThisKeyword
          ? getEnclosingClass(n)
          : resolvedDeclarations(t.ctx.checker, object).find(
              ts.isClassLikeDeclaration,
            );
      if (cls !== owner) return true;
      if (
        object.kind === ts.SyntaxKind.ThisKeyword &&
        isCalledThroughChild(t, n, owner, seen)
      ) {
        return true;
      }
    }
    return !!n.forEachChild(isUse);
  };
  return ts
    .getCodeFiles(t.ctx.program)
    .some(
      (file) =>
        !file.isDeclarationFile && file.text.includes(name) && isUse(file),
    );
}

/**
 * The static functions that use `this` and are called on a child of their class,
 * for the cache: the call may be in the body of any file.
 */
export function staticsCalledThroughChildren(at: Program): string[] {
  return scriptClasses(at.program).flatMap((cls) => {
    if (subclassesOf(at, cls).length === 0) return [];
    return cls.members
      .filter((m) => isStaticMember(m) && !ts.isPropertyDeclaration(m))
      .flatMap((member) => {
        let own: ts.Node | undefined;
        const visit = (node: ts.Node): void => {
          if (node.kind === ts.SyntaxKind.ThisKeyword) own ??= node;
          node.forEachChild(visit);
        };
        visit(member);
        const name = ts.getNameOfDeclaration(member)?.getText();
        return own && isCalledThroughChild({ ctx: at }, own, cls)
          ? [`${cls.getSourceFile().fileName}:${cls.name?.text}.${name}`]
          : [];
      });
  });
}
