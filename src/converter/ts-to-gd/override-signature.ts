/**
 * The parameters of a method that overrides another one. TypeScript lets it take
 * fewer, narrower or other ones; Godot wants a function that can be called like
 * the parent's, and says so only in the editor: an exported game runs with a
 * wrong result.
 */
import * as ts from '../../typescript/index.ts';
import {
  classesAbove,
  heritageOf,
  ownMembers,
  perProgram,
} from './class-chain.ts';
import { emittedType, isSameType } from './emitted-type.ts';
import { isStaticMember } from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';

type Method = ts.MethodDeclaration;

const parents = perProgram<ts.Node, Method | null>();

/** The method it overrides, of a script or of the engine. */
function overridden(
  t: TransformerDelegate,
  method: ts.MethodDeclaration,
): Method | null {
  const answers = parents(t.ctx);
  const known = answers.get(method);
  if (known !== undefined) return known;
  const found = findOverridden(t, method);
  answers.set(method, found);
  return found;
}

function findOverridden(
  t: TransformerDelegate,
  method: ts.MethodDeclaration,
): Method | null {
  const cls = method.parent;
  if (!ts.isClassLikeDeclaration(cls)) return null;
  const heritage = heritageOf(cls);
  if (!heritage) return null;
  const name = method.name.getText();
  const all = isStaticMember(method)
    ? (classesAbove(t.ctx, cls)
        .map((c) => ownMembers(c, name, true))
        .find((m) => m.length > 0) ?? [])
    : ts.getDeclarations(
        t.ctx.checker.getTypeAtLocation(heritage).getProperty(name),
      );
  // An interface has what the typings give every type: TypeScript's `Object`.
  const methods = all
    .filter(ts.isMethodDeclaration)
    .filter((m) => ts.isClassLikeDeclaration(m.parent));
  return methods.find((m) => !!m.body) ?? methods[0] ?? null;
}

interface Parameter {
  node: ts.ParameterDeclaration;
  /** Added to a method that doesn't name it, so without a type and optional. */
  isAdded: boolean;
}

/** The parameters a method goes out with, those of the ones above included. */
function parametersOf(t: TransformerDelegate, method: Method): Parameter[] {
  const own = [...method.parameters].map((node) => ({ node, isAdded: false }));
  if (own.some(({ node }) => node.dotDotDotToken)) return own;
  const parent = overridden(t, method);
  const above = parent ? parametersOf(t, parent) : [];
  return [
    ...own,
    ...above
      .slice(own.length)
      .map(({ node }) => ({ node, isAdded: !node.dotDotDotToken })),
  ];
}

function counterpart(
  t: TransformerDelegate,
  param: ts.ParameterDeclaration,
): Parameter | undefined {
  const method = param.parent;
  if (!ts.isMethodDeclaration(method) || param.dotDotDotToken) return undefined;
  const parent = overridden(t, method);
  return (
    (parent &&
      parametersOf(t, parent)[ts.indexInList(method.parameters, param)]) ??
    undefined
  );
}

/**
 * The type hint a parameter keeps: not one that refuses what the parent takes.
 * Without a hint it takes anything, as it does in TypeScript.
 */
export function overrideHint(
  t: TransformerDelegate,
  param: ts.ParameterDeclaration,
  gdType: string | null,
): string | null {
  if (!gdType) return gdType;
  const above = counterpart(t, param);
  if (!above || above.isAdded || above.node.dotDotDotToken) return gdType;
  const parent = above.node;
  const wanted = emittedType(t, parent);
  // The engine's own `StringName` (`string-names.ts`).
  const own = gdType.replace('StringName', 'String');
  if (!wanted || isSameType(wanted, own)) return gdType;
  const { checker } = t.ctx;
  const ownType = checker.getTypeAtLocation(param.name);
  const parentType = checker.getTypeAtLocation(parent.name);
  const isWider =
    checker.isTypeAssignableTo(parentType, ownType) &&
    !checker.isTypeAssignableTo(ownType, parentType);
  return isWider ? gdType : null;
}

const mayBeLeftOut = (p: ts.ParameterDeclaration) =>
  !!p.initializer || !!p.questionToken;

/** True for one that callers of the parent's method may leave out. */
export function isOptionalAbove(
  t: TransformerDelegate,
  param: ts.ParameterDeclaration,
): boolean {
  if (mayBeLeftOut(param)) return false;
  const above = counterpart(t, param);
  return !!above && (above.isAdded || mayBeLeftOut(above.node));
}

/** The parameters of the parent's method that this one doesn't name. */
export function missingParameters(
  t: TransformerDelegate,
  method: ts.MethodDeclaration,
): string[] {
  if (method.parameters.some((p) => p.dotDotDotToken)) return [];
  const missing = parametersOf(t, method).slice(method.parameters.length);
  if (missing.length === 0) return [];
  const used = new Set<string>();
  const collect = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) used.add(node.text);
    node.forEachChild(collect);
  };
  collect(method);
  return missing.map(({ node: p }) => {
    const base = `_${p.name.getText().replace(/\W/g, '').replace(/^_+/, '')}`;
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}${i}`;
    used.add(name);
    return p.dotDotDotToken ? `...${name}` : `${name} = null`;
  });
}
