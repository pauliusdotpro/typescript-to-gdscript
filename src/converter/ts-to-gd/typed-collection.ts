/**
 * Arrays and dictionaries that are typed at runtime, too.
 *
 * `int[]` goes out as `Array[int]`, and Godot refuses to put an array in it
 * that wasn't created with that type, whatever is in it; the same goes for
 * `Dictionary[K, V]`. A literal takes the type of a declaration it stands in.
 * In every other place the source calls an `int[]` (a property of an object
 * type, an element, a signal's argument, a conditional) nothing gives it one,
 * and `range()`, `map()` and the keys of a plain dictionary never have one.
 *
 * So a value the expression itself has just made goes out as
 * `Array(<expression>, TYPE_INT, "", null)`, Godot's own conversion. It
 * copies, which nobody can see there. A value that something else may hold (a
 * variable, a field, the result of the user's function) is never wrapped, since
 * the copy would cut the sharing. It is reported when `runtime-type.ts` proves
 * that Godot refuses it.
 */

import * as ts from '../../typescript/index.ts';
import { engineTypeName } from '../common/gd-names.ts';
import {
  dictionaryArguments,
  elementOf,
  withoutParameter,
  type Written,
} from './declared-type.ts';
import { effectiveNode } from './effective-parent.ts';
import { collectionType, gdPlaceOf, isSameType } from './emitted-type.ts';
import {
  isConstantName,
  isFreshCollection,
  madeType,
  runtimeType,
} from './runtime-type.ts';
import { typeConstant } from './fresh-names.ts';
import { namesConversion } from './string-names.ts';
import { goesOutConverted } from './json-cast.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { isDictionaryLiteral, withoutWrappers } from './typed-dictionary.ts';
import { dictionaryPlace, siblingType } from './literal-place.ts';
import { placeType } from './value-type.ts';

/**
 * `text`, the output for `node`, typed when the place it goes to needs it.
 * `isKept`: a variable holds it first, so the place can't type a literal.
 */
export function withCollectionType(
  t: TransformerDelegate,
  node: ts.Expression,
  text: string,
  isKept = false,
): string {
  const isLiteral =
    ts.isArrayLiteralExpression(node) || isDictionaryLiteral(t, node);
  if (
    !isLiteral &&
    !ts.isIdentifier(node) &&
    !ts.isPropertyAccessExpression(node) &&
    !ts.isElementAccessExpression(node) &&
    !ts.isCallExpression(node)
  ) {
    return text;
  }
  if (!t.ctx.registry) return text;
  const type = isLiteral
    ? (dictionaryPlace(t, node) ?? siblingType(t, node))
    : placeType(t, node);
  const wanted = type && collectionType(t, type);
  if (!wanted) return text;
  const names = namesConversion(t, node, wanted);
  if (names) return `Array(${text}, ${typeConstant(t, node, names)}, "", null)`;
  const place = gdPlaceOf(t, node);
  if (place.isEngine) return text;
  const isTypedPlace = isSameType(place.gdType, wanted);

  if (isLiteral) {
    if (isTypedPlace && place.typesLiteral && !isKept) return text;
  } else if (!ts.isCallExpression(node) || !isFreshCollection(t, node)) {
    if (isTypedPlace || place.isHandedOver) check(t, node, wanted);
    return text;
  } else {
    const own = madeType(t, node, 'hints');
    if (own !== null && isSameType(own, wanted)) return text;
  }
  const args = constructorArguments(t, type, wanted);
  if (args) {
    const name = wanted.slice(0, wanted.indexOf('['));
    return `${name}(${text}, ${args})`;
  }
  if (isTypedPlace || place.isHandedOver) report(t, node, wanted);
  return text;
}

/** The output for a literal that goes into a variable of its own first. */
export function keptCollection(
  t: TransformerDelegate,
  expr: ts.Expression,
  text: string,
): string {
  const node = withoutWrappers(expr);
  // Any other place has typed it already.
  const isUntyped = /^[[{(]/.test(text);
  return isUntyped &&
    (ts.isArrayLiteralExpression(node) || isDictionaryLiteral(t, node))
    ? withCollectionType(t, node, text, true)
    : text;
}

/** Report a value whose runtime type is certain, and isn't the wanted one. */
function check(
  t: TransformerDelegate,
  node: ts.Expression,
  wanted: string,
): void {
  if (isVouchedFor(node) || goesOutConverted(t, node)) return;
  const type = runtimeType(t, node, 'values');
  if (type === null || isSameType(type, wanted)) return;
  // An array of another type is Godot's to report, it knows classes better.
  if (type !== '' && wanted.startsWith('Array')) return;
  // Godot types a constant itself in a `return`.
  if (ts.isReturnStatement(effectiveNode(node).parent)) {
    if (isConstantName(t, node)) return;
  }
  report(t, node, wanted);
}

function report(
  t: TransformerDelegate,
  node: ts.Expression,
  wanted: string,
): void {
  const isArray = wanted.startsWith('Array');
  t.addDiagnostic(
    node,
    'type-error',
    `This goes into ${isArray ? 'an' : 'a'} \`${wanted}\`, and Godot refuses ` +
      `${isArray ? 'an array' : 'a dictionary'} created without ` +
      `${isArray ? 'this element type' : 'these element types'} at runtime. ` +
      'Write the type where it is created (`' +
      (isArray
        ? 'const list: T[] = [...]'
        : 'const d: Dictionary<K, V> = { ... }') +
      '`), copy it in with `.assign()`, or declare the target as `TSOnly<' +
      `${isArray ? 'T[]' : 'Dictionary<K, V>'}>\` to leave it untyped in ` +
      'GDScript.',
  );
}

/** True when the value is cast to `any` on the way: the user vouches for it. */
function isVouchedFor(node: ts.Expression): boolean {
  for (let n: ts.Node = node.parent; ts.isExpression(n); n = n.parent) {
    if (ts.isAsExpression(n) || ts.isTypeAssertion(n)) {
      if (n.type.kind === ts.SyntaxKind.AnyKeyword) return true;
    } else if (!ts.isParenthesizedExpression(n) && !ts.isNonNullExpression(n)) {
      break;
    }
  }
  const value = withoutWrappers(node);
  return (
    ts.isCallExpression(value) &&
    ts.isPropertyAccessExpression(value.expression) &&
    value.expression.getText() === 'gd.eval'
  );
}

// ─── The type, spelled for `Array()` and `Dictionary()` ──────

/**
 * `<Variant type>, <engine class>, <script>` per element type, or `null` when
 * this file has no name for one.
 */
function constructorArguments(
  t: TransformerDelegate,
  type: Written,
  gdType: string,
): string | null {
  const element = elementOf(t, type);
  const parts = element ? [element] : dictionaryArguments(t, type);
  const [, names] = /^\w+\[(.*)\]$/.exec(gdType)!;
  const gdNames = element ? [names!] : names!.split(', ');
  const args = parts?.map((part, i) =>
    typeArguments(t, withoutParameter(t, part).node, gdNames[i]!),
  );
  return args?.every((a) => a !== null) ? args.join(', ') : null;
}

function typeArguments(
  t: TransformerDelegate,
  node: ts.TypeNode,
  gdName: string,
): string | null {
  const registry = t.ctx.registry!;
  if (registry.isConstructor(gdName)) {
    // `TYPE_PACKED_INT32_ARRAY` for `PackedInt32Array`
    const name = registry
      .getData()
      .globalEnums.find((e) => e.name === 'Variant.Type')
      ?.values.find(
        (v) =>
          v.name.replace(/^TYPE_|_/g, '').toLowerCase() ===
          gdName.toLowerCase(),
      )?.name;
    return name ? `${typeConstant(t, node, name)}, "", null` : null;
  }
  const { checker } = t.ctx;
  const type = checker.getNonNullableType(checker.getTypeFromTypeNode(node));
  if (type.flags & ts.TypeFlags.EnumLike || registry.isGlobalEnum(gdName)) {
    return `${typeConstant(t, node, 'TYPE_INT')}, "", null`;
  }
  const base = engineBase(t, type);
  if (!base) return null;
  if (base === gdName)
    return `${typeConstant(t, node, 'TYPE_OBJECT')}, "${base}", null`;
  if (node.getSourceFile() !== t.ctx.sourceFile) {
    // Written in another file: only a `class_name` means the same here.
    const d = ts.getValueDeclaration(type.getSymbol());
    const isGlobal =
      d &&
      ts.isClassDeclaration(d) &&
      ts.isSourceFile(d.parent) &&
      d.name?.text === gdName &&
      !gdName.startsWith('_');
    if (!isGlobal) return null;
  }
  return `${typeConstant(t, node, 'TYPE_OBJECT')}, "${base}", ${gdName}`;
}

/** The first engine class of `type` and its bases, by its Godot name. */
function engineBase(t: TransformerDelegate, type: ts.Type): string | null {
  for (let c: ts.Type | undefined = type; c;) {
    const symbol = c.getSymbol();
    const name =
      symbol &&
      engineTypeName(symbol.name, ts.getDeclarations(symbol), t.ctx.registry);
    if (name) return name;
    if (!c.isClassOrInterface()) {
      const target: ts.Type | undefined = c.isTypeReference()
        ? c.getTarget()
        : undefined;
      if (!target || target === c) return null;
      c = target;
      continue;
    }
    c = t.ctx.checker.getBaseTypes(c)[0];
  }
  return null;
}
