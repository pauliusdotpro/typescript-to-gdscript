import * as ts from '../../typescript/index.ts';
import { isNumberType } from '../common/number-type.ts';
import { isAmbient } from '../common/gd-names.ts';
import { isPlainObjectType } from './access-rewrite.ts';
import { isArrayLikeType } from './diagnostics.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { atom, type GdExpr } from './precedence.ts';
import { containerType, dictionaryKeyKind, provenKind } from './proven-kind.ts';
import { isIntLiteral } from './literals.ts';
import { emitText, TO_STRING_ERROR } from './text.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import type { TypeSource } from './value-kind.ts';

/**
 * Number keys.
 *
 * A JavaScript object has string keys only: `{ 1: x }`, `d[1]` and `d['1']`
 * all mean the key `"1"`. A GDScript Dictionary keeps `1` and `"1"` apart, so
 * every place that names a key has to agree on one of them. The dictionary's
 * TYPE decides: a number key where it says `number` (`Dictionary<int, V>`,
 * `Record<number, V>`, `{ 1: V }`), a string where it says `string`. A key
 * written as a literal is spelled that way; a key only known at runtime can't
 * be: a number becomes text on the way into a dictionary with string keys, and
 * a whole float an int where the keys are numbers, as a literal is one. A
 * string that is to be a number is reported. A dictionary typed for any key
 * takes keys as written, as in GDScript.
 */
type KeyKind = 'number' | 'string' | 'any';

const STRING_KEY_ERROR =
  'A string key in a dictionary with number keys. TypeScript treats `1` and ' +
  "`'1'` as the same key, GDScript doesn't. Convert it: `int(key)`.";

/** The members of a type, `null` and `undefined` aside. */
function members(type: ts.Type): ts.Type[] {
  const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  return (type.isUnionType() ? type.getTypes() : [type]).filter(
    (u) => !(u.flags & nullish),
  );
}

/** True for a type whose values are Dictionaries in GDScript. */
export function isDictionaryType(t: TypeSource, type: ts.Type): boolean {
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
  if (parts.every(isNumberType)) return 'number';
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
  owner?: ts.Expression,
): GdExpr {
  const inner = withoutOuterWrappers(key);
  const name = numberKeyName(inner);
  if (name !== null) {
    const kind = type ? keyKind(t, type, name) : 'any';
    if (kind === 'string') return atom(`"${name}"`);
    if (kind === 'number' && !isIntText(t, inner)) return atom(name);
  } else if (type && !ts.isStringLiteralLikeNode(inner)) {
    return emitRuntimeKey(t, key, type, owner);
  }
  return t.emitGdExpr(key);
}

/** False for `'1'`, and for `1.0` and `1e2`: the keys `1` and `100`. */
function isIntText(t: TransformerDelegate, key: ts.Expression): boolean {
  if (ts.isStringLiteralLikeNode(key)) return false;
  if (!Number.isSafeInteger(Number(numberKeyName(key)))) return true;
  return isIntLiteral(t.emitExpression(key).replace(/^-|_/g, ''));
}

function emitRuntimeKey(
  t: TransformerDelegate,
  key: ts.Expression,
  type: ts.Type,
  owner: ts.Expression | undefined,
): GdExpr {
  const keyType = t.ctx.checker.getTypeAtLocation(key);
  const given = kindOfType(keyType);
  const isAny = !!(keyType.flags & ts.TypeFlags.Any);
  if (given === 'number' || isAny) {
    const wanted = wantedKind(t, keyType, type);
    if (wanted === 'string') return atom(emitText(t, key));
    if (
      wanted === 'number' &&
      !isAny &&
      provenKind(t, key) !== 'int' &&
      !(owner && dictionaryKeyKind(containerType(t, owner)))
    ) {
      return atom(`${keyFunction(t, key)}(${t.emitExpression(key)})`);
    }
  }
  if (given === 'string') checkStringKey(t, key, keyType, type);
  return t.emitGdExpr(key);
}

/** The kind of the keys that a key of this type can name. */
function wantedKind(
  t: TransformerDelegate,
  keyType: ts.Type,
  type: ts.Type,
): KeyKind {
  const kinds = new Set(
    members(keyType).map((part) =>
      keyKind(
        t,
        type,
        part.isNumberLiteralType() ? String(part.value) : undefined,
      ),
    ),
  );
  return kinds.size === 1 ? [...kinds][0]! : 'any';
}

/** `2` for `2.0`: a Dictionary tells them apart, and holds the int. */
export function keyFunction(t: TransformerDelegate, node: ts.Node): string {
  return t.generated.use(t, node, 'key', '_key', (name) => [
    '# The key of a whole number is an int, also when a float comes to it.',
    `static func ${name}(number):`,
    '\treturn int(number) if number is float and number == int(number) else number',
  ]);
}

function checkStringKey(
  t: TransformerDelegate,
  key: ts.Expression,
  keyType: ts.Type,
  type: ts.Type,
): void {
  const literals = members(keyType).map((part) =>
    part.isStringLiteralType() ? part.value : undefined,
  );
  for (const name of literals) {
    // A name that is no number's is a string key on both sides.
    if (name !== undefined && !isNumberKeyName(name)) continue;
    if (keyKind(t, type, name) !== 'number') continue;
    t.addDiagnostic(key, 'type-error', STRING_KEY_ERROR);
    return;
  }
}

function isFunctionOf(name: ts.PropertyName): boolean {
  const { parent } = name;
  if (!ts.isPropertyAssignment(parent)) return false;
  const value = withoutOuterWrappers(parent.initializer);
  return ts.isArrowFunction(value) || ts.isFunctionExpression(value);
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
  if (name.text === 'toString' && isFunctionOf(name)) {
    t.addDiagnostic(name, 'error', TO_STRING_ERROR);
  }
  if (ts.isNumericLiteral(name) || ts.isStringLiteralLikeNode(name)) {
    return emitDictionaryKey(t, name, type).text;
  }
  return `"${t.escapeGdString((name as ts.Identifier).text)}"`;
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
  if (!(type.flags & ts.TypeFlags.StructuredType)) return;
  const target = checker.getContextualType(node);
  if (!target || target === type) return;
  const inside = engineValueIn(t, type, target, 0);
  if (inside) {
    const { name, path } = inside;
    t.addDiagnostic(
      node,
      'type-error',
      (path ? `\`${path}\` of this value has the type ` : '') +
        `\`${name}\`${path ? ', which' : ''} is not a dictionary. TypeScript ` +
        'accepts it because it has the same members, but an object type is a ' +
        '`Dictionary` in GDScript, and reading one from this value fails at ' +
        `runtime. Pass \`{ … }\`, or type the place as \`${name}\`.`,
    );
    return;
  }
  if (!isDictionaryType(t, type) || !isDictionaryType(t, target)) return;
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

/**
 * The engine value in `type` that `target` reads as an object of the user's: the
 * value itself, an element of an array, or a member, however deep.
 */
function engineValueIn(
  t: TransformerDelegate,
  type: ts.Type,
  target: ts.Type,
  depth: number,
): { name: string; path: string } | null {
  if (type === target || depth > 3) return null;
  const { checker } = t.ctx;
  const own = checker.getNonNullableType(type);
  const wanted = checker.getNonNullableType(target);
  if (own.isUnionType() || wanted.isUnionType()) {
    return depth === 0 ? topLevelEngineValue(t, type, target) : null;
  }
  if (isArrayLikeType(wanted, checker)) {
    if (!isArrayLikeType(own, checker)) return null;
    const [element, place] = [own, wanted].map(
      (list) =>
        checker.getIndexInfoOfType(list, ts.IndexKind.Number)?.valueType,
    );
    const inside =
      element && place && engineValueIn(t, element, place, depth + 1);
    return inside ? { ...inside, path: `[0]${dotted(inside.path)}` } : null;
  }
  const found = topLevelEngineValue(t, own, wanted);
  if (found) return found;
  if (!isDictionaryType(t, own) || !hasOwnProperties(wanted)) return null;
  for (const member of checker.getPropertiesOfType(wanted)) {
    const given = checker.getPropertyOfType(own, member.name);
    if (!given || given === member) continue;
    const inside = engineValueIn(
      t,
      checker.getTypeOfSymbol(given),
      checker.getTypeOfSymbol(member),
      depth + 1,
    );
    if (inside) {
      return { ...inside, path: `${member.name}${dotted(inside.path)}` };
    }
  }
  return null;
}

const dotted = (path: string): string =>
  path === '' || path.startsWith('[') ? path : `.${path}`;

function topLevelEngineValue(
  t: TransformerDelegate,
  type: ts.Type,
  target: ts.Type,
): { name: string; path: string } | null {
  if (!isDictionaryType(t, target)) return null;
  const name = engineValueName(t, type);
  if (name === null) return null;
  return hasOwnProperties(target) || picksFrom(t, target, name)
    ? { name, path: '' }
    : null;
}

/** `Pick<Vector2, 'x'>`: an object type with the members of the engine's. */
function picksFrom(
  t: TransformerDelegate,
  target: ts.Type,
  engineType: string,
): boolean {
  const own = t.ctx.registry?.getClass(engineType)?.properties ?? [];
  return members(target).some(
    (part) =>
      part.isObjectType() &&
      !!(part.objectFlags & ts.ObjectFlags.Mapped) &&
      part.getProperties().some((p) => own.includes(p.name)),
  );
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
