/**
 * Constructor → `_init`, with the field initializers that have to run in it
 * (`field-order.ts`). A class without a constructor gets one for those, with
 * the parameters of its parent's.
 */
import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { isAnonymousClassName } from '../common/index.ts';
import {
  classesAbove,
  constructorOf,
  isEngineClass,
  isScriptClass,
} from './class-chain.ts';
import {
  beforeSuper,
  effectsAbove,
  hasInit,
  isExported,
  moved,
  superStatement,
  type Field,
} from './field-order.ts';
import { DESTRUCTURING_ERROR } from './parameters.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Reject a TypeScript parameter property (`constructor(public x: int)`).
 *
 * GDScript has no such construct, and the dialect does not desugar TS
 * syntax GDScript lacks — destructuring is rejected the same way, even
 * though it too spells out mechanically. Converting it silently would
 * also be wrong: the parameter used to go out as a plain `_init`
 * argument, with no field and no assignment, and every later
 * `self.<name>` then failed in Godot far from the cause.
 */
function reportParameterProperty(
  param: ts.ParameterDeclaration,
  t: TransformerDelegate,
): void {
  const name = param.name.getText();
  t.addDiagnostic(
    param,
    'error',
    `GDScript has no parameter properties — declare \`${name}\` as a ` +
      `class field and assign it in the constructor (\`this.${name} = ` +
      `${name};\`).`,
  );
}

const enclosingClass = (node: ts.Node) =>
  ts.findAncestor(node, ts.isClassLikeDeclaration)!;

export function visitConstructor(
  node: ts.ConstructorDeclaration,
  t: TransformerDelegate,
): void {
  const pos = t.getLineAndCol(node);
  const params = t.emitParameters(node.parameters);
  t.emitter.writeLine(`func _init(${params}):`, pos.line, pos.col);
  t.emitter.indent();
  // Reported after `indent()` so each marker lands inside the body, next
  // to the statements the user has to add. The parameter itself stays in
  // the signature — only its property half has no GDScript form.
  for (const param of node.parameters) {
    if (ts.isParameterPropertyDeclaration(param, node)) {
      reportParameterProperty(param, t);
    }
  }
  if (node.body) {
    if (!superStatement(node)) startWithoutSuper(t, node);
    t.visitBlock(node.body);
  } else {
    t.emitter.writeLine('pass', pos.line, pos.col);
  }
  t.emitter.dedent();
}

/**
 * GDScript runs the `_init` of a parent only when it is called. TypeScript
 * demands the call, but its error stays hidden: most constructors here have an
 * engine class above, where there is nothing to call.
 */
function startWithoutSuper(
  t: TransformerDelegate,
  node: ts.ConstructorDeclaration,
): void {
  const cls = enclosingClass(node);
  const parent = classesAbove(t.ctx, cls).find((c) => hasInit(t.ctx, c));
  const above = classesAbove(t.ctx, cls).find((c) => !!constructorOf(c));
  const isCalled = containsSuperCall(node.body!);
  if (above && !isCalled && doesSomething(t, cls)) {
    const needed = constructorOf(above)!.parameters.some(
      (p) => !p.initializer && !p.questionToken && !p.dotDotDotToken,
    );
    t.addDiagnostic(
      node,
      'type-error',
      `The constructor of \`${above.name?.text ?? 'the parent'}\` never ` +
        'runs, as this one does not call it. Start with ' +
        `\`super(${needed ? '…' : ''});\`.`,
    );
  } else if (parent && !above) {
    // It has only the one written for its fields.
    const pos = t.getLineAndCol(node);
    t.emitter.writeLine('super()', pos.line, pos.col);
  }
  emitMovedFields(t, cls);
}

/** False when leaving out the constructors above makes no difference. */
function doesSomething(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration,
): boolean {
  const { touched, code, outer, leaks } = effectsAbove(t.ctx, cls);
  return touched.size > 0 || code || outer || leaks;
}

function containsSuperCall(node: ts.Node): boolean {
  if (ts.isClassLikeDeclaration(node)) return false;
  if (
    ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.SuperKeyword
  ) {
    return true;
  }
  return !!node.forEachChild(containsSuperCall);
}

/**
 * The statement `super(…)`. False for any other.
 *
 * It is left out where the engine is all there is above: TypeScript wants it
 * there, and Godot refuses it ("Cannot call the parent class' virtual function
 * "_init()""). A class that is only declared may have an `_init` the typings
 * don't mention, so there it stays.
 */
export function emitSuperStatement(
  t: TransformerDelegate,
  node: ts.Statement,
): boolean {
  if (
    !ts.isExpressionStatement(node) ||
    !ts.isCallExpression(node.expression) ||
    node.expression.expression.kind !== ts.SyntaxKind.SuperKeyword
  ) {
    return false;
  }
  const constructor = ts.findAncestor(node, ts.isConstructorDeclaration);
  if (!constructor) return false;
  const cls = enclosingClass(constructor);
  const above = classesAbove(t.ctx, cls);
  const isLeftOut =
    node.expression.arguments.length === 0 &&
    above.length > 0 &&
    above.every(
      (c) =>
        isEngineClass(t.ctx, c) || (isScriptClass(c) && !hasInit(t.ctx, c)),
    ) &&
    above.some((c) => isEngineClass(t.ctx, c));
  if (!isLeftOut) t.emitExpressionAsStatement(node.expression);
  return true;
}

/** Behind `super(…)` and its comments: the fields that wait for it. */
export function emitFieldsAfterSuper(
  t: TransformerDelegate,
  node: ts.Statement,
): void {
  if (!ts.isExpressionStatement(node)) return;
  const constructor = node.parent?.parent;
  if (
    !constructor ||
    !ts.isConstructorDeclaration(constructor) ||
    superStatement(constructor) !== node
  ) {
    return;
  }
  const cls = enclosingClass(constructor);
  reportEarlyThis(t, cls);
  emitMovedFields(t, cls);
}

/**
 * A field used in front of `super(…)`, which sets it only then. TypeScript's
 * error for any `this` there stays hidden as well.
 */
function reportEarlyThis(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration,
): void {
  const { touched } = beforeSuper(t.ctx, cls);
  for (const field of moved(t.ctx, cls)) {
    const name = field.name.getText();
    const early = touched.get(name);
    if (!early) continue;
    t.addDiagnostic(
      early.getSourceFile() === t.ctx.sourceFile ? early : cls,
      'type-error',
      `Move \`super(…)\` in front of this: \`${name}\` only gets its value ` +
        'after it.',
    );
  }
}

function emitMovedFields(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration,
): void {
  for (const field of moved(t.ctx, cls)) {
    const pos = t.getLineAndCol(field);
    const value = t.emitExpression(field.initializer);
    t.emitter.writeLine(
      `self.${field.name.getText()} = ${value}`,
      pos.line,
      pos.col,
    );
  }
}

/** The fields that move where the class has no constructor to take them. */
export function needsConstructor(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration,
): boolean {
  return !constructorOf(cls) && moved(t.ctx, cls).size > 0;
}

export function emitGeneratedConstructor(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration,
): void {
  const above = classesAbove(t.ctx, cls);
  const parent = above.find((c) => !!constructorOf(c));
  const params = parent ? constructorOf(parent)!.parameters : [];
  const [first] = moved(t.ctx, cls);
  const pos = t.getLineAndCol(first!);
  const problem = params.map((p) => cannotRepeat(t, p)).find((p) => p !== null);
  if (problem) {
    const names = params.map((p) => p.name.getText()).join(', ');
    t.addDiagnostic(
      first!.name,
      'error',
      `\`${first!.name.getText()}\` gets its value after the constructor of ` +
        `\`${parent!.name?.text ?? 'the parent'}\` has run, so ` +
        `\`${cls.name?.text ?? 'this class'}\` needs a constructor, and ` +
        `${problem}. Write it: \`constructor(…) { super(${names}); }\`.`,
    );
  }
  const list = problem
    ? ''
    : t.emitParameters(params as ts.NodeArray<ts.ParameterDeclaration>);
  t.emitter.writeLine(`func _init(${list}):`, pos.line, pos.col);
  t.emitter.indent();
  if (above.some((c) => hasInit(t.ctx, c))) {
    const args = problem ? [] : params.map((p) => p.name.getText());
    t.emitter.writeLine(`super(${args.join(', ')})`, pos.line, pos.col);
  }
  emitMovedFields(t, cls);
  t.emitter.dedent();
}

/** Why a parameter of the parent can't be written here again, or null. */
function cannotRepeat(
  t: TransformerDelegate,
  param: ts.ParameterDeclaration,
): string | null {
  const name = param.name.getText();
  if (!ts.isIdentifier(param.name)) return DESTRUCTURING_ERROR;
  if (param.dotDotDotToken) return `\`...${name}\` can't be passed on`;
  const file = param.getSourceFile();
  if (file.isDeclarationFile && param.questionToken) {
    return `the default of \`${name}\` is not known here`;
  }
  if (file === t.ctx.sourceFile) return null;
  const isForeign = (node: ts.Node): boolean =>
    (ts.isIdentifier(node) &&
      (node.parent as { name?: ts.Node }).name !== node &&
      !isKnownEverywhere(t, node)) ||
    node.kind === ts.SyntaxKind.ThisKeyword ||
    ts.isFunctionLike(node) ||
    !!node.forEachChild(isForeign);
  if (param.initializer && isForeign(param.initializer)) {
    return `the default of \`${name}\` belongs to another file`;
  }
  return param.type && isForeign(param.type)
    ? `the type of \`${name}\` belongs to another file`
    : null;
}

/** True for what the engine has, a type that is erased and a `class_name`. */
function isKnownEverywhere(
  t: TransformerDelegate,
  name: ts.Identifier,
): boolean {
  return resolvedDeclarations(t.ctx.checker, name).every(
    (d) =>
      isAmbient(d) ||
      ts.isTypeAliasDeclaration(d) ||
      ts.isInterfaceDeclaration(d) ||
      ts.isTypeParameterDeclaration(d) ||
      (ts.isClassDeclaration(d) &&
        ts.isSourceFile(d.parent) &&
        !!d.name &&
        !isAnonymousClassName(d.name.text)),
  );
}

/**
 * True when a field goes out without its value, which `_init` sets. An exported
 * one keeps it as well: the inspector shows it, and a scene only stores what is
 * something else.
 */
export function isSetInConstructor(
  t: TransformerDelegate,
  field: ts.PropertyDeclaration,
  gdType: string | null,
): boolean {
  const cls = enclosingClass(field);
  if (!moved(t.ctx, cls).has(field as Field)) return false;
  if (!isExported(field)) return true;
  if (isPlainValue(field.initializer!)) return false;
  if (!gdType) {
    t.addDiagnostic(
      field.name,
      'error',
      `Give \`${field.name.getText()}\` a type: it is exported, and gets its ` +
        'value only when the constructor of the parent class has run.',
    );
  }
  return true;
}

/** The same without the object: it can stand in the declaration, too. */
function isPlainValue(node: ts.Node): boolean {
  if (
    node.kind === ts.SyntaxKind.ThisKeyword ||
    ts.isNewExpression(node) ||
    ts.isAwaitExpression(node) ||
    (ts.isCallExpression(node) &&
      !(
        ts.isIdentifier(node.expression) &&
        /^[A-Z]|^preload$/.test(node.expression.text)
      ))
  ) {
    return false;
  }
  return !node.forEachChild((child) => !isPlainValue(child));
}
