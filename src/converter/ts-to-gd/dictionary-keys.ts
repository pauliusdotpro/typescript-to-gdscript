import * as ts from '../../typescript/index.ts';
import { isAmbient } from '../common/gd-names.ts';
import { isPlainObjectType } from './access-rewrite.ts';
import { isArrayLikeType } from './diagnostics.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { atom, type GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Number keys.
 *
 * A JavaScript object has string keys only: `{ 1: x }`, `d[1]` and `d['1']`
 * all mean the key `"1"`. A GDScript Dictionary keeps `1` and `"1"` apart, so
 * every place that names a key has to agree on one of them. The dictionary's
 * TYPE decides: a number key where it says `number` (`Dictionary<int, V>`,
 * `Record<number, V>`, `{ 1: V }`), a string where it says `string`. A key
 * written as a literal is spelled that way; a key only known at runtime can't
 * be, and is reported when its type is the other one. A dictionary typed for
 * any key takes keys as written, as in GDScript.
 */
type KeyKind = 'number' | 'string' | 'any';

const KEY_ERROR = {
  number:
    'A string key in a dictionary with number keys. TypeScript treats `1` and ' +
    "`'1'` as the same key, GDScript doesn't. Convert it: `int(key)`.",
  string:
    'A number key in a dictionary with string keys. TypeScript turns it into ' +
    "a string, GDScript keeps `1` and `'1'` apart. Convert it: `str(key)`, or " +
    'type the dictionary with number keys: `Dictionary<int, V>`.',
};

/** The members of a type, `null` and `undefined` aside. */
function members(type: ts.Type): ts.Type[] {
  const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  return (type.isUnionType() ? type.getTypes() : [type]).filter(
    (u) => !(u.flags & nullish),
  );
}

/** True for a type whose values are Dictionaries in GDScript. */
export function isDictionaryType(
  t: TransformerDelegate,
  type: ts.Type,
): boolean {
  const parts = members(type);
  return (
    parts.length > 0 &&
    parts.every(
      (part) =>
        part.getAliasSymbol()?.name === 'Dictionary' ||
        isPlainObjectType(part, t.ctx.checker, t.ctx.registry),
    )
  );
}

function kindOfType(type: ts.Type | undefined): KeyKind {
  if (!type) return 'any';
  const parts = members(type);
  if (parts.length === 0) return 'any';
  if (parts.every((p) => p.flags & ts.TypeFlags.NumberLike)) return 'number';
  if (parts.every((p) => p.flags & ts.TypeFlags.StringLike)) return 'string';
  return 'any';
}

/** How the property `name` was declared: `{ 1: V }` or `{ '1': V }`. */
function declaredKind(owner: ts.Type, prop: ts.Symbol): KeyKind {
  for (const d of ts.getDeclarations(prop)) {
    let name: ts.Node | undefined = ts.getNameOfDeclaration(d);
    if (name && ts.isComputedPropertyName(name)) name = name.expression;
    if (!name) continue;
    if (ts.isNumericLiteral(name) || ts.isPrefixUnaryExpression(name)) {
      return 'number';
    }
    if (ts.isStringLiteralLikeNode(name)) return 'string';
  }
  // Mapped from a union of keys: `Dictionary<1 | 2, V>`.
  return kindOfType(owner.getAliasTypeArguments()?.[0]);
}

/** What the type says about the key `name`, or about its keys at large. */
function keyKind(
  t: TransformerDelegate,
  type: ts.Type,
  name: string | undefined,
): KeyKind {
  const { checker } = t.ctx;
  const kinds = new Set<KeyKind>();
  for (const part of members(type)) {
    const prop = name === undefined ? undefined : part.getProperty(name);
    if (prop) {
      kinds.add(declaredKind(part, prop));
      continue;
    }
    const byNumber = checker.getIndexInfoOfType(part, ts.IndexKind.Number);
    const byString = checker.getIndexInfoOfType(part, ts.IndexKind.String);
    if (byNumber && !byString) kinds.add('number');
    else if (byString && !byNumber) kinds.add('string');
    else kinds.add('any');
  }
  return kinds.size === 1 ? [...kinds][0]! : 'any';
}

/** `1`, `-1`, `'1'`: the name of the key in JavaScript, if it is a number's. */
function numberKeyName(node: ts.Expression): string | null {
  if (ts.isNumericLiteral(node)) return node.text;
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  ) {
    return String(-Number(node.operand.text));
  }
  if (!ts.isStringLiteralLikeNode(node)) return null;
  return isNumberKeyName(node.text) ? node.text : null;
}

function isNumberKeyName(name: string): boolean {
  return /^-?\d/.test(name) && String(Number(name)) === name;
}

/**
 * The GDScript of a key into a dictionary of the given type (none known:
 * `undefined`), wherever one is written: `{ [key]: v }`, `d[key]`, `key in d`,
 * `d.get(key)`.
 */
export function emitDictionaryKey(
  t: TransformerDelegate,
  key: ts.Expression,
  type: ts.Type | undefined,
): GdExpr {
  const inner = withoutOuterWrappers(key);
  const name = numberKeyName(inner);
  if (name !== null) {
    const kind = type ? keyKind(t, type, name) : 'any';
    if (kind === 'string') return atom(`"${name}"`);
    if (kind === 'number' && ts.isStringLiteralLikeNode(inner))
      return atom(name);
  } else if (type && !ts.isStringLiteralLikeNode(inner)) {
    checkRuntimeKey(t, key, type);
  }
  return t.emitGdExpr(key);
}

function checkRuntimeKey(
  t: TransformerDelegate,
  key: ts.Expression,
  type: ts.Type,
): void {
  const keyType = t.ctx.checker.getTypeAtLocation(key);
  const given = kindOfType(keyType);
  if (given === 'any') return;
  const literals = members(keyType).map((part) =>
    part.isStringLiteralType() || part.isNumberLiteralType()
      ? String(part.value)
      : undefined,
  );
  for (const name of literals) {
    // A name that is no number's is a string key on both sides.
    if (given === 'string' && name !== undefined && !isNumberKeyName(name)) {
      continue;
    }
    const wanted = keyKind(t, type, name);
    if (wanted === 'any' || wanted === given) continue;
    t.addDiagnostic(key, 'type-error', KEY_ERROR[wanted]);
    return;
  }
}

/** The key of a `key: value` in an object literal or a dictionary pattern. */
export function emitPropertyKey(
  t: TransformerDelegate,
  name: ts.PropertyName,
  literal: ts.ObjectLiteralExpression,
): string {
  const context = t.ctx.checker.getContextualType(literal);
  const type =
    context && isDictionaryType(t, context)
      ? context
      : t.ctx.checker.getTypeAtLocation(literal);
  if (ts.isComputedPropertyName(name)) {
    return emitDictionaryKey(t, name.expression, type).text;
  }
  if (ts.isNumericLiteral(name) || ts.isStringLiteralLikeNode(name)) {
    return emitDictionaryKey(t, name, type).text;
  }
  return `"${t.escapeGdString(name.getText())}"`;
}

/**
 * True when a call's first argument is a key into the dictionary it is called
 * on. The typings name that parameter `key`: `get`, `has`, `set`, `erase`.
 */
export function takesDictionaryKey(
  t: TransformerDelegate,
  node: ts.CallExpression,
): node is ts.CallExpression & { expression: ts.PropertyAccessExpression } {
  if (!ts.isPropertyAccessExpression(node.expression)) return false;
  const { checker } = t.ctx;
  const signature = checker.getResolvedSignature(node);
  const declaration = ts.getSignatureDeclaration(signature);
  return (
    signature.getParameters()[0]?.name === 'key' &&
    !!declaration &&
    isAmbient(declaration) &&
    isDictionaryType(t, checker.getTypeAtLocation(node.expression.expression))
  );
}

// ---- A value going into a dictionary type ----

/**
 * Report a value whose GDScript is not the dictionary its place asks for.
 * TypeScript compares the shapes, GDScript has the value: a `Vector2` fits
 * `{ x: float }` and has no `get("x")`, and a dictionary with number keys fits
 * `Record<string, V>`, where every string key misses. An object is fine, it
 * reads its properties through `get` like a Dictionary. An object literal is
 * emitted for the type it goes into, so it needs no check.
 */
export function checkDictionaryValue(
  t: TransformerDelegate,
  node: ts.Expression,
): void {
  if (!isValueKind(node)) return;
  const { checker } = t.ctx;
  const type = checker.getTypeAtLocation(node);
  const engineValue = engineValueName(t, type);
  if (engineValue === null && !isDictionaryType(t, type)) return;
  const target = checker.getContextualType(node);
  if (!target || !isDictionaryType(t, target)) return;

  if (engineValue !== null) {
    if (!hasOwnProperties(target)) return;
    t.addDiagnostic(
      node,
      'type-error',
      `\`${engineValue}\` is not a dictionary. TypeScript accepts it because ` +
        'it has the same members, but an object type is a `Dictionary` in ' +
        'GDScript, and reading one from this value fails at runtime. Pass ' +
        `\`{ … }\`, or type the place as \`${engineValue}\`.`,
    );
    return;
  }
  const given = overallKind(t, type);
  const wanted = overallKind(t, target);
  if (given !== 'any' && wanted !== 'any' && given !== wanted) {
    t.addDiagnostic(
      node,
      'type-error',
      `This dictionary has ${given} keys, and ${wanted} keys are read from ` +
        "it here. TypeScript treats `1` and `'1'` as the same key, GDScript " +
        "doesn't. Use one key type.",
    );
  }
}

/** Expressions that name or produce a value built somewhere else. */
function isValueKind(node: ts.Expression): boolean {
  return (
    ts.isIdentifier(node) ||
    ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node) ||
    ts.isCallExpression(node)
  );
}

/** The name of an engine value type: a `Vector2`, an `Array`. */
function engineValueName(t: TransformerDelegate, type: ts.Type): string | null {
  for (const part of members(type)) {
    if (isArrayLikeType(part, t.ctx.checker)) return 'Array';
    const symbol = part.getSymbol();
    const name = symbol?.name;
    if (
      name &&
      name !== 'Dictionary' &&
      t.ctx.registry?.isConstructor(name) &&
      ts.getDeclarations(symbol).some(isAmbient)
    ) {
      return name;
    }
  }
  return null;
}

/** A shape the user wrote, with members to read. */
function hasOwnProperties(type: ts.Type): boolean {
  return members(type).some((part) =>
    part
      .getProperties()
      .some((p) => ts.getDeclarations(p).some((d) => !isAmbient(d))),
  );
}

/** The kind of every number-like key of a type, when it has just one. */
function overallKind(t: TransformerDelegate, type: ts.Type): KeyKind {
  const kinds = new Set<KeyKind>([keyKind(t, type, undefined)]);
  for (const part of members(type)) {
    for (const prop of part.getProperties()) {
      if (isNumberKeyName(prop.name)) kinds.add(declaredKind(part, prop));
    }
  }
  kinds.delete('any');
  return kinds.size === 1 ? [...kinds][0]! : 'any';
}
