/**
 * The element types an array or a dictionary carries at runtime.
 *
 * Godot stops at `typed = plain` when `plain` was created without them:
 * "Trying to assign an array of type "Array" to a variable of type
 * "Array[int]"". TypeScript sees `number[]` on both sides. This proves which
 * types a value has, from everything the project stores in the variable or
 * field it comes from. What can't be proven is left open: a wrong report would
 * block code that works.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import {
  collectionType,
  emittedType,
  gdTypeOf,
  isTypedCollection,
} from './emitted-type.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { isDictionaryLiteral, withoutWrappers } from './typed-dictionary.ts';
import {
  calledDeclaration,
  declarationsOf,
  dictionaryPlace,
  placeType,
} from './value-type.ts';

/** `Array[int]`, `''` for a value that certainly has none, null: not known. */
export type RuntimeType = string | null;

/**
 * What a proof may use. The output of a file is kept until a type it can see
 * changes, and code in another file's functions is none, so what is WRITTEN
 * goes by `hints`: declarations, and the variables of the own file. A report
 * goes by everything the project stores (`values`).
 */
export type Proof = 'hints' | 'values';

/** Answers per node. A new program may assign other values. */
const answers = {
  hints: new WeakMap<ts.TypeChecker, WeakMap<ts.Node, unknown>>(),
  values: new WeakMap<ts.TypeChecker, WeakMap<ts.Node, unknown>>(),
};

/** The answer for a node, `open` while it is being worked out. */
function once<T>(
  t: TransformerDelegate,
  by: Proof,
  node: ts.Node,
  open: T,
  prove: () => T,
): T {
  let known = answers[by].get(t.ctx.checker);
  if (!known) answers[by].set(t.ctx.checker, (known = new WeakMap()));
  if (!known.has(node)) {
    known.set(node, open);
    known.set(node, prove());
  }
  return known.get(node) as T;
}

/** The one type all values have, null when they differ or one is not known. */
function common(types: readonly RuntimeType[]): RuntimeType {
  const [first] = types;
  return first !== undefined && types.every((type) => type === first)
    ? first
    : null;
}

export function runtimeType(
  t: TransformerDelegate,
  value: ts.Expression,
  by: Proof,
): RuntimeType {
  const node = withoutWrappers(value);
  if (ts.isArrayLiteralExpression(node)) {
    const type = placeType(t, node);
    return (type && collectionType(t, type)) ?? '';
  }
  if (isDictionaryLiteral(t, node)) {
    const type = dictionaryPlace(t, node);
    return (type && collectionType(t, type)) ?? '';
  }
  if (ts.isConditionalExpression(node)) {
    return common([
      runtimeType(t, node.whenTrue, by),
      runtimeType(t, node.whenFalse, by),
    ]);
  }
  if (by === 'values' && isJsonValue(t, node)) return '';
  if (ts.isCallExpression(node)) return resultType(t, node, by);
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return null;
  }
  const declarations = declarationsOf(t, node);
  const [d] = declarations;
  // A getter and its setter are one property.
  if (!d || (declarations.length !== 1 && !ts.isAccessorDeclaration(d)))
    return null;
  const hint = emittedType(t, d);
  if (isTypedCollection(hint)) return hint;
  if (
    isAmbient(d) ||
    (!ts.isVariableDeclaration(d) &&
      !ts.isPropertyDeclaration(d) &&
      !ts.isPropertyAssignment(d))
  ) {
    return null;
  }
  if (by === 'hints' && !ts.isVariableDeclaration(d)) return null;
  return once<RuntimeType>(t, by, d, null, () => heldType(t, d, by));
}

type Holder =
  ts.VariableDeclaration | ts.PropertyDeclaration | ts.PropertyAssignment;

/** Every value a variable, field or property is given, null if one is not known. */
function heldValues(
  t: TransformerDelegate,
  d: Holder,
): readonly ts.Expression[] | null {
  if (!ts.isIdentifier(d.name) && !ts.isStringLiteral(d.name)) return null;
  // The editor may have stored another value.
  if (ts.isPropertyDeclaration(d) && ts.getDecorators(d)?.length) return null;
  // The variable of a `for` starts with none.
  if (!ts.isVariableDeclaration(d) || !ts.isForOfStatement(d.parent.parent)) {
    const values = d.initializer ? [d.initializer] : [];
    const isConst =
      ts.isVariableDeclaration(d) && !!(d.parent.flags & ts.NodeFlags.Const);
    if (!isConst) {
      for (const value of assignedValues(t, d, d.name.text)) {
        if (value === null) return null;
        values.push(value);
      }
    }
    const held = values.filter(
      (v) => withoutWrappers(v).kind !== ts.SyntaxKind.NullKeyword,
    );
    return held.length > 0 ? held : null;
  }
  return null;
}

function heldType(t: TransformerDelegate, d: Holder, by: Proof): RuntimeType {
  const values = heldValues(t, d);
  return values && common(values.map((v) => runtimeType(t, v, by)));
}

interface Assignment {
  target: ts.Identifier | ts.StringLiteral;
  value: ts.Expression;
}

/** All `x = value` and `a.x = value` of the project, by the name `x`. */
const assignments = new WeakMap<ts.Program, Map<string, Assignment[]>>();

function assignmentsTo(t: TransformerDelegate, name: string): Assignment[] {
  const { program } = t.ctx;
  let byName = assignments.get(program);
  if (!byName) {
    const found = new Map<string, Assignment[]>();
    const visit = (node: ts.Node): void => {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ) {
        const left = withoutWrappers(node.left);
        const target = ts.isPropertyAccessExpression(left)
          ? left.name
          : ts.isElementAccessExpression(left)
            ? left.argumentExpression
            : left;
        if (ts.isIdentifier(target) || ts.isStringLiteral(target)) {
          const list = found.get(target.text);
          const assignment = { target, value: node.right };
          if (list) list.push(assignment);
          else found.set(target.text, [assignment]);
        }
      }
      node.forEachChild(visit);
    };
    for (const file of ts.getCodeFiles(program)) {
      if (!file.isDeclarationFile) visit(file);
    }
    assignments.set(program, (byName = found));
  }
  return byName.get(name) ?? [];
}

/**
 * What the project assigns to a variable or property, null for a value that
 * can't be told.
 */
function assignedValues(
  t: TransformerDelegate,
  d: ts.Declaration & { name: ts.Node },
  name: string,
): (ts.Expression | null)[] {
  const { checker } = t.ctx;
  const symbol = checker.getSymbolAtLocation(d.name);
  const values: (ts.Expression | null)[] = [];
  for (const { target, value } of assignmentsTo(t, name)) {
    // A local is only assigned in its own file.
    if (
      ts.isVariableDeclaration(d) &&
      target.getSourceFile() !== d.getSourceFile()
    ) {
      continue;
    }
    const assigned = checker.getSymbolAtLocation(target);
    // An access TypeScript can't resolve may be this one.
    if (!assigned || !symbol) values.push(null);
    else if (assigned === symbol) values.push(value);
  }
  return values;
}

// ─── Calls ───────────────────────────────────────────────────

/** Methods that return a copy of their receiver, with its types. */
const KEEPS_TYPE = new Set([
  'duplicate',
  'duplicate_deep',
  'filter',
  'merged',
  'slice',
]);

/** A call of the engine's that makes the array or dictionary it returns. */
export function isFreshCollection(
  t: TransformerDelegate,
  node: ts.CallExpression,
): boolean {
  const { checker } = t.ctx;
  const callee = node.expression;
  if (isArrayAddition(t, node)) return true;
  if (!isEngineCall(t, node)) return false;
  if (ts.isIdentifier(callee)) {
    if (callee.text === 'range') return true;
    // `Array(array)` shares its argument; `Array(packed)` makes an array.
    return (
      callee.text === 'Array' &&
      node.arguments.every((a) => !isArray(t, a)) &&
      checker.isArrayType(checker.getTypeAtLocation(node))
    );
  }
  if (!ts.isPropertyAccessExpression(callee)) return false;
  const method = callee.name.text;
  if (isArray(t, callee.expression)) {
    return method !== 'merged' && (method === 'map' || KEEPS_TYPE.has(method));
  }
  if (method === 'keys' || method === 'values') return isArray(t, node);
  return (
    (method === 'duplicate' || method === 'merged') &&
    isDictionaryMethod(t, node)
  );
}

function isArray(t: TransformerDelegate, node: ts.Expression): boolean {
  const { checker } = t.ctx;
  return checker.isArrayType(checker.getTypeAtLocation(node));
}

/** `gd.ops.add` of two arrays. */
function isArrayAddition(
  t: TransformerDelegate,
  node: ts.CallExpression,
): boolean {
  const callee = node.expression;
  return (
    ts.isPropertyAccessExpression(callee) &&
    callee.name.text === 'add' &&
    ts.isPropertyAccessExpression(callee.expression) &&
    callee.expression.name.text === 'ops' &&
    ts.isIdentifier(callee.expression.expression) &&
    callee.expression.expression.text === 'gd' &&
    isArray(t, node)
  );
}

function isEngineCall(t: TransformerDelegate, node: ts.CallExpression) {
  const callee = node.expression;
  const declarations = declarationsOf(t, callee);
  if (!declarations.every(isAmbient)) return false;
  if (ts.isIdentifier(callee)) return true;
  return declarations.every(
    (d) =>
      !ts.isInterfaceDeclaration(d.parent) ||
      isCollectionInterface(t, d.parent.name.text),
  );
}

/** The typings give a dictionary its methods through `Object`, too. */
function isCollectionInterface(t: TransformerDelegate, name: string): boolean {
  return (
    name === 'Array' ||
    name === 'Object' ||
    name.startsWith('Dictionary') ||
    !!t.ctx.registry?.isConstructor(name)
  );
}

function isDictionaryMethod(
  t: TransformerDelegate,
  node: ts.CallExpression,
): boolean {
  return declarationsOf(t, node.expression).some(
    (d) =>
      ts.isInterfaceDeclaration(d.parent) &&
      /^(Object$|Dictionary)/.test(d.parent.name.text),
  );
}

function resultType(
  t: TransformerDelegate,
  node: ts.CallExpression,
  by: Proof,
): RuntimeType {
  const declaration = calledDeclaration(t, node);
  if (declaration && !isAmbient(declaration)) {
    if (
      !ts.isMethodDeclaration(declaration) &&
      !ts.isFunctionDeclaration(declaration)
    ) {
      return null;
    }
    const hint = gdTypeOf(t, declaration.type);
    if (isTypedCollection(hint)) return hint;
    return once<RuntimeType>(t, by, declaration, null, () => {
      const values = returnedValues(declaration);
      return values && common(values.map((v) => runtimeType(t, v, by)));
    });
  }
  if (isFreshCollection(t, node)) {
    // It is given the type of its place, like a literal.
    const type = placeType(t, node);
    return (type && collectionType(t, type)) ?? madeType(t, node, by);
  }
  // A converted script of an addon says what it returns.
  const hint = gdTypeOf(t, declaration?.type);
  return isTypedCollection(hint) ? hint : null;
}

/** The types a fresh collection has by itself, see {@link isFreshCollection}. */
export function madeType(
  t: TransformerDelegate,
  node: ts.CallExpression,
  by: Proof,
): RuntimeType {
  if (isArrayAddition(t, node)) {
    const types = node.arguments.map((a) => runtimeType(t, a, by));
    return types.includes(null) ? null : (common(types) ?? '');
  }
  const callee = node.expression;
  if (!ts.isPropertyAccessExpression(callee)) return '';
  const method = callee.name.text;
  if (method === 'map') return '';
  const receiver = runtimeType(t, callee.expression, by);
  if (method !== 'keys' && method !== 'values') return receiver;
  const args = /^Dictionary\[([^,]+), (.+)\]$/.exec(receiver ?? '');
  if (args) return `Array[${method === 'keys' ? args[1] : args[2]}]`;
  return receiver;
}

/** The values a function returns, null when one is not known. */
export function returnedValues(
  fn: ts.MethodDeclaration | ts.FunctionDeclaration,
): ts.Expression[] | null {
  // An overload signature, or a method a subclass has to write.
  if (!fn.body || fn.asteriskToken) return null;
  const returned: (ts.Expression | undefined)[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) || ts.isClassLikeDeclaration(node)) return;
    if (ts.isReturnStatement(node)) returned.push(node.expression);
    node.forEachChild(visit);
  };
  fn.body.forEachChild(visit);
  const values = returned.filter((v) => v !== undefined);
  return values.length > 0 && values.length === returned.length ? values : null;
}

// ─── JSON ────────────────────────────────────────────────────

/**
 * True for a value read out of parsed JSON: Godot's parser never gives an array
 * or a dictionary element types, whatever the result is cast to.
 */
function isJsonValue(t: TransformerDelegate, value: ts.Expression): boolean {
  const node = withoutWrappers(value);
  if (ts.isConditionalExpression(node)) {
    const parts = [node.whenTrue, node.whenFalse].filter(
      (v) => withoutWrappers(v).kind !== ts.SyntaxKind.NullKeyword,
    );
    return parts.length > 0 && parts.every((v) => isJsonValue(t, v));
  }
  if (ts.isElementAccessExpression(node)) {
    return isJsonValue(t, node.expression);
  }
  if (ts.isCallExpression(node)) {
    if (declarationsOf(t, node.expression).some(isJsonMember)) return true;
    const callee = node.expression;
    if (
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === 'get' &&
      isDictionaryMethod(t, node)
    ) {
      return isJsonValue(t, callee.expression);
    }
    const fn = calledDeclaration(t, node);
    if (
      !fn ||
      isAmbient(fn) ||
      (!ts.isMethodDeclaration(fn) && !ts.isFunctionDeclaration(fn)) ||
      isTypedCollection(gdTypeOf(t, fn.type))
    ) {
      return false;
    }
    return once(t, 'values', fn.body ?? fn, false, () => {
      const values = (returnedValues(fn) ?? []).filter(
        (v) => withoutWrappers(v).kind !== ts.SyntaxKind.NullKeyword,
      );
      return values.length > 0 && values.every((v) => isJsonValue(t, v));
    });
  }
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return false;
  }
  const [d] = declarationsOf(t, node);
  if (d && isJsonMember(d)) return true;
  if (
    ts.isPropertyAccessExpression(node) &&
    (!d || ts.isPropertySignatureDeclaration(d)) &&
    isJsonValue(t, node.expression)
  ) {
    // Something else may have been stored there since.
    return (
      !d ||
      assignedValues(t, d as ts.PropertySignatureDeclaration, node.name.text)
        .length === 0
    );
  }
  if (!d || isAmbient(d)) return false;
  if (ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d)) {
    if (isTypedCollection(emittedType(t, d))) return false;
    return once(t, 'values', d.name, false, () => {
      const values = heldValues(t, d);
      return !!values && values.every((v) => isJsonValue(t, v));
    });
  }
  return false;
}

/** `JSON.parse_string()`, and the `data` of a `JSON` object. */
function isJsonMember(d: ts.Declaration): boolean {
  const name = ts.getNameOfDeclaration(d)?.getText();
  return (
    isAmbient(d) &&
    (name === 'parse_string' || name === 'data' || name === 'get_data') &&
    ts.isClassDeclaration(d.parent) &&
    d.parent.name?.text === 'JSON'
  );
}

/** True for a namespace constant, a GDScript `const`. */
export function isConstantName(
  t: TransformerDelegate,
  value: ts.Expression,
): boolean {
  const node = withoutWrappers(value);
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return false;
  }
  return resolvedDeclarations(
    t.ctx.checker,
    ts.isIdentifier(node) ? node : node.name,
  ).some(
    (d) =>
      ts.isVariableDeclaration(d) && !!ts.findAncestor(d, ts.isModuleBlock),
  );
}
