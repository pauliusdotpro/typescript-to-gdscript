/**
 * Field initializers that have to run in a constructor.
 *
 * `new B()` runs, in TypeScript, the fields of the parent `A`, the constructor of
 * `A`, the fields of `B`, the constructor of `B`. Godot sets the fields of all
 * classes first, and only then runs the constructors. Mostly nothing can tell.
 * Where something can, the initializer moves behind `super()`, into a
 * constructor written for it if there is none:
 *
 *   twice: int = this.base * 2;   →   var twice: int
 *                                     func _init():
 *                                         super()
 *                                         self.twice = self.base * 2
 *
 * That is so when the constructor of a parent
 * - touches the field, through a method the child overrides;
 * - writes what the initializer reads, or either one runs code of any kind.
 * It is also so for a parent whose fields run code, when a child computes the
 * arguments of `super(…)` with code that could be seen from there.
 *
 * Which fields move depends on the bodies of functions in other files, so the
 * answer for the whole program is part of the cache key.
 */

import * as ts from '../../typescript/index.ts';
import {
  classesAbove,
  constructorOf,
  heritageOf,
  isEngineClass,
  isScriptClass,
  perProgram,
  scriptClasses,
  subclassesOf,
  type Program,
} from './class-chain.ts';
import { isStaticMember } from './own-class-ref.ts';
import {
  addEffects,
  EffectScan,
  noEffects,
  type Effects,
} from './run-effects.ts';

export type Field = ts.PropertyDeclaration & { initializer: ts.Expression };

const isHelper = (expr: ts.Expression, name: string) =>
  ts.isCallExpression(expr) && expr.expression.getText() === `gd.${name}`;

function decoratorNames(node: ts.Node): string[] {
  return (ts.getDecorators(node) ?? []).map((d) => {
    const { expression: e } = d;
    return (ts.isCallExpression(e) ? e.expression : e).getText();
  });
}

/** A field that gets its first value when the object is made. */
export function isInitializedField(m: ts.ClassElement): m is Field {
  return (
    ts.isPropertyDeclaration(m) &&
    !!m.initializer &&
    !isStaticMember(m) &&
    !ts.isClassExpression(m.initializer) &&
    !['signal', 'enum'].some((name) => isHelper(m.initializer!, name)) &&
    // It waits for `_ready`.
    !decoratorNames(m).includes('onready')
  );
}

/** What is computed for its first value: of `gd.getset({…})`, the `value`. */
export function firstValue(field: Field): ts.Expression | undefined {
  const init = field.initializer;
  if (!isHelper(init, 'getset')) return init;
  const [options] = (init as ts.CallExpression).arguments;
  if (!options || !ts.isObjectLiteralExpression(options)) return undefined;
  return options.properties
    .filter(ts.isPropertyAssignment)
    .find((p) => p.name.getText() === 'value')?.initializer;
}

/** One with accessors keeps its value: setting it later would run the setter. */
export const canMove = (m: Field): boolean =>
  !isHelper(m.initializer, 'getset');

export const isExported = (m: ts.Node): boolean =>
  decoratorNames(m).some((name) => name.startsWith('export'));

/** The `super(…)` of a constructor, as a statement of its body. */
export function superStatement(
  constructor: ts.ConstructorDeclaration | undefined,
): ts.ExpressionStatement | undefined {
  return constructor?.body?.statements.find(
    (s): s is ts.ExpressionStatement =>
      ts.isExpressionStatement(s) && isSuperCall(s.expression),
  );
}

const isSuperCall = (e: ts.Expression): e is ts.CallExpression =>
  ts.isCallExpression(e) && e.expression.kind === ts.SyntaxKind.SuperKeyword;

/** What a constructor does up to its `super(…)`, the arguments included. */
export function beforeSuper(
  at: Program,
  cls: ts.ClassLikeDeclaration,
): Effects {
  const run = new EffectScan(at, cls);
  const constructor = constructorOf(cls);
  const call = superStatement(constructor);
  const isFirst = call === constructor?.body?.statements[0];
  const hasArguments =
    !!call && (call.expression as ts.CallExpression).arguments.length > 0;
  if (constructor?.body && call && (!isFirst || hasArguments)) {
    for (const stmt of constructor.body.statements) {
      run.scan(stmt);
      if (stmt === call) break;
    }
  }
  return run.effects;
}

const creations = perProgram<ts.Node, Map<ts.Node, Effects>>();

/** What the constructor of `parent` does to an object of the class `of`. */
function creation(
  at: Program,
  of: ts.ClassLikeDeclaration,
  parent: ts.ClassLikeDeclaration,
): Effects {
  let answers = creations(at).get(of);
  if (!answers) creations(at).set(of, (answers = new Map<ts.Node, Effects>()));
  const known = answers.get(parent);
  if (known) return known;
  const run = new EffectScan(at, of);
  if (isScriptClass(parent)) {
    run.scanConstructor(parent);
    for (const field of moved(at, parent)) {
      run.effects.touched.set(field.name.getText(), field);
      run.effects.written.add(field.name.getText());
      run.scan(field.initializer);
    }
  } else if (constructorOf(parent)) {
    // Written in GDScript: anything but what it needs a child for.
    run.effects.code = true;
  }
  answers.set(parent, run.effects);
  return run.effects;
}

/** What the constructors above `cls` do to an object of `cls` or a child. */
export function effectsAbove(
  at: Program,
  cls: ts.ClassLikeDeclaration,
): Effects {
  const all = noEffects();
  const above = classesAbove(at, cls).filter(
    (c) => !isEngineClass(at, c) && (constructorOf(c) || moved(at, c).size > 0),
  );
  if (above.length === 0) return all;
  for (const of of [cls, ...subclassesOf(at, cls)]) {
    for (const parent of above) addEffects(all, creation(at, of, parent));
  }
  return all;
}

/** What Godot gives a field of the type without an initializer. */
const isEmpty = (init: ts.Expression) =>
  /^(0(\.0*)?|false|null|''|"")$/.test(init.getText());

const movedFields = perProgram<ts.Node, ReadonlySet<Field>>();

/** The fields of a class that are set in its constructor, in their order. */
export function moved(
  at: Program,
  cls: ts.ClassLikeDeclaration,
): ReadonlySet<Field> {
  const answers = movedFields(at);
  const known = answers.get(cls);
  if (known) return known;
  const result = new Set<Field>();
  answers.set(cls, result);
  if (!isScriptClass(cls) || !heritageOf(cls)) return result;
  const fields = cls.members.filter(isInitializedField);
  if (fields.length === 0) return result;
  const above = effectsAbove(at, cls);
  const early = noEffects();
  for (const c of [cls, ...subclassesOf(at, cls)]) {
    addEffects(early, beforeSuper(at, c));
  }

  if (above.touched.size === 0 && !(above.code || above.leaks || early.code)) {
    return result;
  }
  const names = new Set<string>();
  for (const field of fields) {
    if (!canMove(field)) continue;
    const name = field.name.getText();
    const run = new EffectScan(at, cls);
    run.scan(field.initializer);
    const { touched, code, outer, leaks } = run.effects;
    const readsThis = touched.size > 0 || leaks;
    const isLate =
      above.leaks ||
      above.written.has(name) ||
      // `0` can stay: that is what the field has without it, too.
      (above.touched.has(name) && !isEmpty(field.initializer)) ||
      [...touched.keys()].some((n) => above.written.has(n) || names.has(n)) ||
      (code && (above.code || early.code)) ||
      (code && readsThis && above.written.size > 0) ||
      (outer && (above.code || early.code)) ||
      // After one that has moved, in the order of the source.
      (names.size > 0 && (code || outer));
    if (!isLate) continue;
    names.add(name);
    result.add(field);
  }
  return result;
}

/** True when the class has an `_init` of its own in the `.gd`. */
export const hasInit = (at: Program, cls: ts.ClassLikeDeclaration): boolean =>
  !!constructorOf(cls) || moved(at, cls).size > 0;

/** Every field of the program that moves, for the cache key. */
export function movedFieldNames(at: Program): string[] {
  return scriptClasses(at.program).flatMap((cls) =>
    [...moved(at, cls)].map(
      (field) => `${cls.getSourceFile().fileName}:${field.name.getText()}`,
    ),
  );
}
