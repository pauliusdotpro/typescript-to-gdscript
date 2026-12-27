/**
 * Where parsed JSON gets a type: `JSON.parse_string(text) as Save`.
 *
 * TypeScript takes the author's word for it. In GDScript the numbers would
 * stay floats and the arrays untyped, so the value goes through a function that
 * converts it (`json-functions.ts`).
 */

import * as ts from '../../typescript/index.ts';
import { gdPlaceOf } from './emitted-type.ts';
import { JsonFunctions, nameOf, typeName } from './json-functions.ts';
import {
  isUnclear,
  needsWork,
  SchemaReader,
  type Schema,
} from './json-schema.ts';
import { isUntyped, mayBeJson } from './json-source.ts';
import { isOuterWrapper } from './operator-tokens.ts';
import type { GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';

const UNCLEAR_WARNING =
  'All numbers in parsed JSON are floats, and this type does not tell which ' +
  'ones have to become an `int`: it has a type parameter, or members that ' +
  'only differ in that. Cast to a type that says it, one with a different ' +
  'text or number in each member of a union.';

const readers = new WeakMap<ts.TypeChecker, SchemaReader>();

function schemaOf(t: TransformerDelegate, type: ts.Type): Schema {
  let reader = readers.get(t.ctx.checker);
  if (!reader) readers.set(t.ctx.checker, (reader = new SchemaReader(t)));
  return reader.read(type);
}

/** The type a value without one is given right here, null for none. */
function givenType(
  t: TransformerDelegate,
  node: ts.Expression,
): ts.Type | null {
  if (isCast(node) && !isUntyped(t, node)) {
    return t.ctx.checker.getTypeAtLocation(node);
  }
  // `const save: Save = raw as any;`. A wrapper around it decides itself.
  if (isOuterWrapper(node.parent) || !isUntyped(t, node)) return null;
  const type = t.ctx.checker.getContextualType(node);
  return type && !(type.flags & ts.TypeFlags.AnyOrUnknown) ? type : null;
}

/** The type that a value goes out converted to, null when it stays as it is. */
export function convertedCast(
  t: TransformerDelegate,
  value: ts.Expression,
): ts.TypeNode | null {
  for (let node = value; isOuterWrapper(node); node = node.expression) {
    if (!isCast(node) || isUntyped(t, node)) continue;
    const found = conversionOf(t, node);
    if (found && found.schema.kind !== 'unknown') return node.type;
  }
  return null;
}

/** True for a value that is converted where it stands, or by a cast around it. */
export function goesOutConverted(
  t: TransformerDelegate,
  value: ts.Expression,
): boolean {
  for (let node = value; ; node = node.parent as ts.Expression) {
    if (conversionOf(t, node)) return true;
    if (!isOuterWrapper(node.parent)) return false;
  }
}

function conversionOf(
  t: TransformerDelegate,
  node: ts.Expression,
): { value: ts.Expression; type: ts.Type; schema: Schema } | null {
  if (!isCast(node) && !isNamedOrCalled(node)) return null;
  const type = givenType(t, node);
  if (!type) return null;
  const value = isCast(node) ? node.expression : node;
  if (!mayBeJson(t, value)) return null;
  const schema = schemaOf(t, type);
  return needsWork(schema) ? { value, type, schema } : null;
}

function isCast(
  node: ts.Expression,
): node is ts.AsExpression | ts.TypeAssertion {
  return ts.isAsExpression(node) || ts.isTypeAssertion(node);
}

function isNamedOrCalled(node: ts.Expression): boolean {
  return (
    ts.isIdentifier(node) ||
    ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node) ||
    ts.isCallExpression(node)
  );
}

/** The converted value, null when there is nothing to convert. `emit` is what it is without. */
export function emitJsonCast(
  t: TransformerDelegate,
  node: ts.Expression,
  emit: (value: ts.Expression) => GdExpr,
): string | null {
  const found = conversionOf(t, node);
  if (!found) return null;
  const { value, type, schema } = found;
  if (isUnclear(schema)) t.addDiagnostic(node, 'warning', UNCLEAR_WARNING);
  if (schema.kind === 'unknown') return null;
  if (schema.kind === 'int') {
    // A hint converts it.
    if (gdPlaceOf(t, node).gdType !== null) return null;
    if (!mayBeMissing(type)) return `int(${emit(value).text})`;
  }
  const functions = new JsonFunctions(t, node);
  const name = typeName(type);
  const fn = functions.use(
    schema,
    name && /^[A-Z]\w*$/.test(name) && name !== 'Array'
      ? name
      : nameFor(schema),
    t.ctx.checker.typeToString(type, node),
  );
  return `${fn}(${emit(value).text})`;
}

function mayBeMissing(type: ts.Type): boolean {
  return (type.isUnionType() ? type.getTypes() : [type]).some(
    (part) => !!(part.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)),
  );
}

/** `hero` in `_json_hero_array`. */
function elementName(schema: Schema): string {
  return (schema.kind === 'object' && nameOf(schema)) || 'mixed';
}

function nameFor(schema: Schema): string {
  switch (schema.kind) {
    case 'array':
      return `${schema.gd ?? elementName(schema.element)}_array`;
    case 'tuple':
      return 'tuple';
    case 'record':
      return 'dictionary';
    case 'int':
      return 'int';
    default:
      return 'data';
  }
}
