/**
 * Which class extends which, over the whole program, however the `extends`
 * names it: by import, by its global name (a wrapper in the generated typings)
 * or by `preload`.
 */

import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import type { TransformContext } from '../common/index.ts';
import { isStaticMember } from './own-class-ref.ts';

/** What looking at classes needs; the cache key is made without a converter. */
export type Program = Pick<
  TransformContext,
  'program' | 'checker' | 'registry'
>;

/** Answers kept for one program: the nodes of a file outlive it. */
export function perProgram<K extends object, V>(): (
  at: Pick<Program, 'program'>,
) => Map<K, V> {
  const all = new WeakMap<ts.Program, Map<K, V>>();
  return ({ program }) => {
    let known = all.get(program);
    if (!known) all.set(program, (known = new Map<K, V>()));
    return known;
  };
}

/** What a class `extends`, as it is written. */
export function heritageOf(
  cls: ts.ClassLikeDeclaration,
): ts.HeritageClauseElement | undefined {
  return cls.heritageClauses?.find(
    (c) => c.token === ts.SyntaxKind.ExtendsKeyword,
  )?.types[0];
}

/** A class with a `.ts` behind it. */
export const isScriptClass = (cls: ts.ClassLikeDeclaration): boolean =>
  !cls.getSourceFile().isDeclarationFile;

/** A class of Godot itself. */
export function isEngineClass(
  { registry }: Pick<Program, 'registry'>,
  cls: ts.ClassLikeDeclaration,
): boolean {
  const name = cls.name?.text;
  return (
    !isScriptClass(cls) &&
    !!name &&
    (registry ? registry.hasClass(name) || name === 'GodotObject' : false)
  );
}

function classNamedBy(
  checker: ts.TypeChecker,
  heritage: ts.HeritageClauseElement,
): ts.ClassLikeDeclaration | undefined {
  const [name] = baseName(heritage.parent.parent as ts.ClassLikeDeclaration);
  // A name is cheaper to ask for than its type, and this is asked for every
  // class of a project.
  const declarations = name
    ? resolvedDeclarations(checker, name)
    : ts.getDeclarations(checker.getTypeAtLocation(heritage).getSymbol());
  return declarations.find(ts.isClassLikeDeclaration);
}

/** What the `extends` of a class names, where it is a name. */
function baseName(cls: ts.ClassLikeDeclaration): ts.Node[] {
  const heritage = heritageOf(cls);
  const base = heritage && ts.getHeritageBase(heritage);
  if (!base) return [];
  const name = ts.isPropertyAccessExpression(base) ? base.name : base;
  return ts.isIdentifier(name) ? [name] : [];
}

/** The class it extends; the wrappers of the typings are looked through. */
export function baseClass(
  { checker }: Pick<Program, 'checker'>,
  cls: ts.ClassLikeDeclaration,
): ts.ClassLikeDeclaration | undefined {
  let current: ts.ClassLikeDeclaration | undefined = cls;
  for (let depth = 0; current && depth < 100; depth++) {
    const heritage = heritageOf(current);
    const base: ts.ClassLikeDeclaration | undefined =
      heritage && classNamedBy(checker, heritage);
    if (!base || base === cls) return undefined;
    // `declare global { class Foo extends ScriptClass {} }`
    if (isScriptClass(base) || base.members.length > 0 || !heritageOf(base)) {
      return base;
    }
    current = base;
  }
  return undefined;
}

const chains = perProgram<ts.Node, readonly ts.ClassLikeDeclaration[]>();

/** The classes above it, the nearest first, up to the first of the engine. */
export function classesAbove(
  at: Program,
  cls: ts.ClassLikeDeclaration,
): readonly ts.ClassLikeDeclaration[] {
  const answers = chains(at);
  const known = answers.get(cls);
  if (known) return known;
  const above: ts.ClassLikeDeclaration[] = [];
  let base = baseClass(at, cls);
  while (base && !above.includes(base)) {
    above.push(base);
    base = isEngineClass(at, base) ? undefined : baseClass(at, base);
  }
  answers.set(cls, above);
  return above;
}

type Children = Map<ts.Node, ts.ClassLikeDeclaration[]>;
const childrenOf = new WeakMap<ts.Program, Children>();

/** The direct subclasses of every class. */
function children(at: Pick<Program, 'program' | 'checker'>): Children {
  const known = childrenOf.get(at.program);
  if (known) return known;
  const result: Children = new Map();
  const classes = scriptClasses(at.program);
  at.checker.prefetchSymbols(classes.flatMap(baseName));
  for (const cls of classes) {
    const base = heritageOf(cls) && baseClass(at, cls);
    if (!base) continue;
    result.set(base, [...(result.get(base) ?? []), cls]);
  }
  childrenOf.set(at.program, result);
  return result;
}

const classesByFile = new WeakMap<ts.SourceFile, ts.ClassLikeDeclaration[]>();

/** Every class the project writes, but for those the converter refuses. */
export function scriptClasses(program: ts.Program): ts.ClassLikeDeclaration[] {
  return ts.getCodeFiles(program).flatMap((file) => {
    if (file.isDeclarationFile) return [];
    let classes = classesByFile.get(file);
    if (!classes) classesByFile.set(file, (classes = classesIn(file)));
    return classes;
  });
}

function classesIn(
  scope: ts.SourceFile | ts.ModuleBlock,
): ts.ClassLikeDeclaration[] {
  return scope.statements.flatMap((stmt) => {
    if (ts.isClassDeclaration(stmt)) return stmt;
    const body = ts.isModuleDeclaration(stmt) ? stmt.body : undefined;
    return body && ts.isModuleBlock(body) ? classesIn(body) : [];
  });
}

/** All classes below it, over the whole program. */
export function subclassesOf(
  at: Pick<Program, 'program' | 'checker'>,
  cls: ts.Node,
): ts.ClassLikeDeclaration[] {
  const direct = children(at);
  const result: ts.ClassLikeDeclaration[] = [];
  const pending = [...(direct.get(cls) ?? [])];
  for (const sub of pending) {
    if (result.includes(sub)) continue;
    result.push(sub);
    pending.push(...(direct.get(sub) ?? []));
  }
  return result;
}

/** The members of a class with that name, implementations first. */
export function ownMembers(
  cls: ts.ClassLikeDeclaration,
  name: string,
  isStatic = false,
): ts.ClassElement[] {
  return cls.members.filter((m) => {
    const own = ts.getNameOfDeclaration(m);
    return (
      !!own &&
      (ts.isIdentifier(own) || ts.isStringLiteral(own)) &&
      own.text === name &&
      isStaticMember(m) === isStatic
    );
  });
}

/** The constructor with a body; that of a declared class has none. */
export function constructorOf(
  cls: ts.ClassLikeDeclaration,
): ts.ConstructorDeclaration | undefined {
  const all = cls.members.filter(ts.isConstructorDeclaration);
  return all.find((c) => !!c.body) ?? all[0];
}
