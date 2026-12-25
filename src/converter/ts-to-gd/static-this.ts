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
import {
  getEnclosingClass,
  isStaticContext,
  isStaticMember,
} from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';

const subclassesByProgram = new WeakMap<
  ts.Program,
  ReadonlyMap<ts.Node, readonly ts.ClassLikeDeclaration[]>
>();

/** The direct subclasses of every class, over the whole program. */
function subclasses(
  t: TransformerDelegate,
): ReadonlyMap<ts.Node, readonly ts.ClassLikeDeclaration[]> {
  const { program, checker } = t.ctx;
  const known = subclassesByProgram.get(program);
  if (known) return known;
  const result = new Map<ts.Node, ts.ClassLikeDeclaration[]>();
  const walk = (node: ts.Node): void => {
    if (ts.isClassLikeDeclaration(node)) {
      const extended = node.heritageClauses?.find(
        (c) => c.token === ts.SyntaxKind.ExtendsKeyword,
      )?.types[0];
      const base = extended && ts.getHeritageBase(extended);
      const name =
        base && ts.isPropertyAccessExpression(base) ? base.name : base;
      for (const d of name ? resolvedDeclarations(checker, name) : []) {
        const list = result.get(d) ?? [];
        result.set(d, [...list, node]);
      }
    }
    node.forEachChild(walk);
  };
  for (const file of ts.getCodeFiles(program)) {
    if (!file.isDeclarationFile) walk(file);
  }
  subclassesByProgram.set(program, result);
  return result;
}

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

  const pending = [...(subclasses(t).get(cls) ?? [])];
  const seen = new Set<ts.Node>();
  for (const sub of pending) {
    if (seen.has(sub)) continue;
    seen.add(sub);
    pending.push(...(subclasses(t).get(sub) ?? []));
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
