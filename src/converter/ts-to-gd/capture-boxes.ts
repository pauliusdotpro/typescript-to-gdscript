/**
 * Writes the locals that a lambda shares with the code around it as arrays of
 * one element. `captures.ts` decides which ones that are.
 */

import * as ts from '../../typescript/index.ts';
import { localName } from './accessor-field.ts';
import { boxedLocal, capturesOf, capturing, type Local } from './captures.ts';
import { emittedType } from './emitted-type.ts';
import { freshName } from './fresh-names.ts';
import { isMatchCase } from './match-branch.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * The variable the box is in. A parameter and the variable of a `for...of` are
 * there without it, so their box takes a name of its own.
 */
function boxName(t: TransformerDelegate, local: Local): string {
  const name = localName(t, local.name);
  return local.isGiven ? freshName(t, local.name, `${name}_box`) : name;
}

/** The value of a boxed local where it is used, null for any other name. */
export function emitBoxedUse(
  t: TransformerDelegate,
  id: ts.Identifier,
): string | null {
  const local = boxedLocal(t, id);
  if (!local) return null;
  // The box of a parameter is made in the body.
  const use = local.references.find((r) => r.node === id);
  if (local.isGiven && use && isBeforeBody(t, local, id)) {
    return localName(t, id);
  }
  return `${boxName(t, local)}[0]`;
}

/** In a default value, or in the `when` of a `gd.match`. */
function isBeforeBody(
  t: TransformerDelegate,
  local: Local,
  node: ts.Node,
): boolean {
  const fn = local.decl.parent;
  if (!ts.isFunctionLike(fn)) return false;
  for (let n = node; n !== fn && n.parent; n = n.parent) {
    if (ts.isParameterDeclaration(n) && n.parent === fn) return true;
    if (
      isMatchCase(t, fn) &&
      ts.isPropertyAssignment(n) &&
      n.name.getText() !== 'do' &&
      ts.isObjectLiteralExpression(n.parent) &&
      n.parent === literalOf(fn)
    ) {
      return true;
    }
  }
  return false;
}

/** The object of a case with bindings: `(x) => ({ … })`. */
function literalOf(fn: ts.Node): ts.Node | undefined {
  let body: ts.Node | undefined = ts.isArrowFunction(fn) ? fn.body : undefined;
  while (body && ts.isParenthesizedExpression(body)) body = body.expression;
  return body;
}

/** `Array[int]`; GDScript has no `Array[Array[int]]`. */
function boxHint(type: string | null): string {
  return type && type !== 'Variant' && !type.includes('[')
    ? `: Array[${type}]`
    : '';
}

/** What the variable holds before anything is written to it. */
function emptyValue(t: TransformerDelegate, local: Local): string {
  const type = emittedType(t, local.decl);
  switch (type) {
    case null:
    case 'Variant':
      return 'null';
    case 'int':
      return '0';
    case 'float':
      return '0.0';
    case 'bool':
      return 'false';
    case 'String':
      return '""';
  }
  if (type.includes('[')) return type.startsWith('Array') ? '[]' : '{}';
  if (t.ctx.diagInfo.constructors.has(type)) return `${type}()`;
  const { checker } = t.ctx;
  const { flags } = checker.getTypeAtLocation(local.name);
  const isEnum = flags & (ts.TypeFlags.NumberLike | ts.TypeFlags.EnumLike);
  return isEnum ? '0' : 'null';
}

function writeBox(t: TransformerDelegate, local: Local, value: string): void {
  const pos = t.getLineAndCol(local.decl);
  const hint = boxHint(emittedType(t, local.decl));
  t.emitter.writeLine(
    `var ${boxName(t, local)}${hint} = [${value}]`,
    pos.line,
    pos.col,
  );
}

/** `var n_box: Array[int] = [n]` for each boxed one of the names. */
export function emitGivenBoxes(
  t: TransformerDelegate,
  names: readonly ts.Node[],
): void {
  for (const id of names) {
    const local = boxedLocal(t, id);
    if (local) writeBox(t, local, localName(t, local.name));
  }
}

/** The boxes a function starts with: those of its parameters. */
export function emitParameterBoxes(t: TransformerDelegate, fn: ts.Node): void {
  if (!ts.isFunctionLike(fn)) return;
  const { parameters } = fn as ts.FunctionLikeDeclaration;
  emitGivenBoxes(
    t,
    parameters.map((p) => p.name),
  );
}

/** Used by a function that is made before the variable's own statement. */
function isHoisted(t: TransformerDelegate, local: Local): boolean {
  const group = capturesOf(t).recursion.get(local);
  return [...capturing(local, group)].some((l) => l.end <= local.decl.pos);
}

/** The boxes that a function above the declaration already needs. */
export function emitHoistedBoxes(
  t: TransformerDelegate,
  statements: readonly ts.Statement[],
): void {
  for (const statement of statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const { name } of statement.declarationList.declarations) {
      const local = boxedLocal(t, name);
      if (local && isHoisted(t, local)) {
        writeBox(t, local, emptyValue(t, local));
      }
    }
  }
}

/**
 * The declaration of a boxed variable. `value` writes out what it starts with,
 * null for nothing.
 */
export function emitBoxedDeclaration(
  t: TransformerDelegate,
  id: ts.Node,
  value: (() => string) | null,
): void {
  const local = boxedLocal(t, id)!;
  const hoisted = isHoisted(t, local);
  if (!value) {
    if (!hoisted) writeBox(t, local, emptyValue(t, local));
    return;
  }
  const { initializer } = local.decl;
  const usesItself = local.references.some(
    ({ node }) =>
      initializer && node.pos >= initializer.pos && node.end <= initializer.end,
  );
  if (!hoisted && !usesItself) {
    writeBox(t, local, value());
    return;
  }
  if (!hoisted) writeBox(t, local, emptyValue(t, local));
  const pos = t.getLineAndCol(local.decl);
  t.emitter.writeLine(
    `${boxName(t, local)}[0] = ${value()}`,
    pos.line,
    pos.col,
  );
}

/**
 * Each round of a `for (let i = 0; …)` has a variable of its own, which starts
 * with the last value: `i = [i[0]]`, in front of the step.
 */
export function emitNextRound(
  t: TransformerDelegate,
  loop: ts.ForStatement,
): void {
  for (const id of variablesOf(loop)) {
    const local = boxedLocal(t, id);
    if (!local) continue;
    const pos = t.getLineAndCol(local.decl);
    const name = boxName(t, local);
    t.emitter.writeLine(`${name} = [${name}[0]]`, pos.line, pos.col);
  }
}

/** A function in the initializer keeps the variables the loop starts with. */
export function emitFirstRound(
  t: TransformerDelegate,
  loop: ts.ForStatement,
): void {
  const { initializer } = loop;
  const isKept = variablesOf(loop).some((id) => {
    const local = boxedLocal(t, id);
    return local?.references.some(
      ({ node, lambdas }) => lambdas.length > 0 && node.end <= initializer!.end,
    );
  });
  if (isKept) emitNextRound(t, loop);
}

function variablesOf(loop: ts.ForStatement): readonly ts.Node[] {
  const { initializer } = loop;
  return initializer && ts.isVariableDeclarationList(initializer)
    ? initializer.declarations.map((d) => d.name)
    : [];
}

// ---- What can't be boxed ----

const EVAL_ERROR = (name: string) =>
  `Raw GDScript can't use \`${name}\`: a function shares it with the code ` +
  'around it, so it is no plain variable in GDScript. Copy it into a `const` ' +
  'for the raw code, and write to it in TypeScript.';

const DEFAULT_ERROR = (name: string) =>
  `A function in this place can't share \`${name}\`, which changes later. ` +
  'Make the function in the body instead.';

const LEAK_WARNING = (name: string) =>
  `\`${name}\` holds a function that uses \`${name}\` itself. Godot never ` +
  'frees such a function, nor what it uses. Use a method, or set ' +
  `\`${name}\` to something else when it is done.`;

/** Report the captures that no box can put right. */
export function checkCaptures(t: TransformerDelegate): void {
  const { boxed, recursion } = capturesOf(t);
  for (const local of new Set([...boxed, ...recursion.keys()])) {
    const name = local.name.text;
    for (const { node, lambdas } of local.references) {
      if (!ts.isIdentifier(node)) {
        t.addDiagnostic(node, 'error', EVAL_ERROR(name));
      } else if (
        boxed.has(local) &&
        local.isGiven &&
        lambdas.length > 0 &&
        isBeforeBody(t, local, node)
      ) {
        t.addDiagnostic(node, 'error', DEFAULT_ERROR(name));
      }
    }
    if (holdsItself(t, local)) {
      t.addDiagnostic(local.decl.name, 'warning', LEAK_WARNING(name));
    }
  }
}

/** True when the box may hold a function that holds the box. */
function holdsItself(t: TransformerDelegate, local: Local): boolean {
  const { boxed, byNode, recursion } = capturesOf(t);
  if (!boxed.has(local) || !mayHoldFunction(t, local)) return false;
  const lambdas = capturing(local, recursion.get(local));
  const seen = new Set<ts.Node>();
  const reaches = (node: ts.Node): boolean => {
    if (lambdas.has(node)) return true;
    const other = ts.isIdentifier(node) ? byNode.get(node) : undefined;
    if (other && other !== local && !seen.has(other.name)) {
      seen.add(other.name);
      if (valuesOf(other).some(reaches)) return true;
    }
    return !!node.forEachChild(reaches);
  };
  return valuesOf(local).some(reaches);
}

/** What is written to a variable. */
function valuesOf(local: Local): ts.Expression[] {
  const { decl, references } = local;
  const written = references.flatMap(({ write }) =>
    write && ts.isBinaryExpression(write.node) ? [write.node.right] : [],
  );
  return decl.initializer ? [decl.initializer, ...written] : written;
}

function mayHoldFunction(t: TransformerDelegate, local: Local): boolean {
  const { checker } = t.ctx;
  const type = checker.getNonNullableType(
    checker.getTypeAtLocation(local.name),
  );
  const plain =
    ts.TypeFlags.NumberLike |
    ts.TypeFlags.StringLike |
    ts.TypeFlags.BooleanLike |
    ts.TypeFlags.Void;
  const members = type.isUnionType() ? type.getTypes() : [type];
  return members.some(
    (m) =>
      !(m.flags & plain) &&
      !t.ctx.diagInfo.bannedInTypes.has(m.getSymbol()?.name ?? ''),
  );
}
