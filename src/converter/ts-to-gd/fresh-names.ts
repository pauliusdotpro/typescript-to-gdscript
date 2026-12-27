import * as ts from '../../typescript/index.ts';
import { classesAbove, ownMembers } from './class-chain.ts';
import { newNamesOfLocals } from './local-names.ts';
import { getEnclosingClass } from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';

const wordsByFile = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

/** Every name in a file, those in raw GDScript, texts and comments as well. */
export function wordsOf(file: ts.SourceFile): ReadonlySet<string> {
  let words = wordsByFile.get(file);
  if (!words) {
    wordsByFile.set(file, (words = new Set(file.text.match(/[\w$]+/g))));
  }
  return words;
}

/** The names given out in a conversion. */
interface Given {
  readonly byNode: Map<ts.Node, Map<string, string>>;
  /** In a member of a class or module: a lambda in it sees them all. */
  readonly byMember: Map<ts.Node, Set<string>>;
}

const givenIn = new WeakMap<TransformerDelegate, Given>();

function givenNames(t: TransformerDelegate): Given {
  let given = givenIn.get(t);
  if (!given) {
    givenIn.set(t, (given = { byNode: new Map(), byMember: new Map() }));
  }
  return given;
}

/**
 * A name for a local that the source doesn't have: `base`, or `base2` when it is
 * taken by anything in the file, a local that got another name, the constant of
 * an imported script or a name from here.
 */
export function newName(
  t: TransformerDelegate,
  node: ts.Node,
  base: string,
): string {
  let member = node;
  for (let n = node; n.parent; n = n.parent) {
    if (ts.isClassElement(n) || ts.isFunctionLike(n)) member = n;
  }
  const { byMember } = givenNames(t);
  let taken = byMember.get(member);
  if (!taken) byMember.set(member, (taken = new Set()));
  const words = wordsOf(t.ctx.sourceFile);
  const locals = newNamesOfLocals(t);
  const scripts = new Set(t.moduleNames.values());
  let name = base;
  for (
    let i = 2;
    words.has(name) || locals.has(name) || scripts.has(name) || taken.has(name);
    i++
  ) {
    name = `${base}${i}`;
  }
  taken.add(name);
  return name;
}

/** {@link newName}, and the same one when it is asked again for the node. */
export function freshName(
  t: TransformerDelegate,
  node: ts.Node,
  base: string,
): string {
  const { byNode } = givenNames(t);
  let names = byNode.get(node);
  if (!names) byNode.set(node, (names = new Map()));
  let name = names.get(base);
  if (!name) names.set(base, (name = newName(t, node, base)));
  return name;
}

/**
 * One of Godot's constants for the types, `TYPE_INT`. By its long name where the
 * class or the file has something of its own under the short one.
 */
export function typeConstant(
  t: TransformerDelegate,
  node: ts.Node,
  name: string,
): string {
  const owner = getEnclosingClass(node);
  const isOwn =
    declaredNames(t.ctx.sourceFile).has(name) ||
    (!!owner &&
      (!!t.ctx.checker.getTypeAtLocation(owner).getProperty(name) ||
        classesAbove(t.ctx, owner).some(
          (cls) => ownMembers(cls, name, true).length > 0,
        )));
  return isOwn ? `Variant.Type.${name}` : name;
}

const declaredByFile = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

/** What a file declares anywhere in it. */
function declaredNames(file: ts.SourceFile): ReadonlySet<string> {
  const known = declaredByFile.get(file);
  if (known) return known;
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    const { name } = node as { name?: ts.Node };
    if (
      name &&
      ts.isIdentifier(name) &&
      !ts.isPropertyAccessExpression(node) &&
      !ts.isImportSpecifier(node)
    ) {
      names.add(name.text);
    }
    node.forEachChild(visit);
  };
  visit(file);
  declaredByFile.set(file, names);
  return names;
}
