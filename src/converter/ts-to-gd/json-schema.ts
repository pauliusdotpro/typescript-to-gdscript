/**
 * What parsed JSON has to become to have a type.
 *
 * Godot's parser gives a float for every number, and arrays and dictionaries
 * without element types. A type says which numbers are ints and which arrays
 * are typed in GDScript; this reads it off the checker, so it works through
 * `Pick`, mapped types and generics. `json-functions.ts` writes the code.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient } from '../common/gd-names.ts';
import { numberName } from '../common/number-type.ts';
import { isPlainObjectType } from './access-rewrite.ts';
import type { TypeSource } from './value-kind.ts';

export type Schema =
  | { kind: 'int' }
  /** Right as it is, or no value of JSON at all. */
  | { kind: 'plain' }
  /** Nothing tells which numbers are ints. */
  | { kind: 'unknown' }
  | { kind: 'array'; element: Schema; gd: string | null }
  | { kind: 'tuple'; elements: readonly Schema[]; rest: Schema | null }
  | {
      kind: 'record';
      keys: 'string' | 'int' | 'number';
      value: Schema;
      /** The element types of a `Dictionary[K, V]`. */
      gd: readonly [string, string] | null;
    }
  | ObjectSchema
  /** One of several, told apart by the type of the value. */
  | { kind: 'union'; parts: readonly Schema[] };

export interface ObjectSchema {
  kind: 'object';
  /** One type, or the members of a union. */
  types: readonly ts.Type[];
  /** By name. Filled in later, as a type may contain itself. */
  properties: Map<string, Schema>;
  /** Properties whose key is a number in GDScript: `{ 1: V }`. */
  numberKeys: readonly string[];
  /** Where the members of a union disagree: the property that tells them apart. */
  cases: { property: string; members: readonly SchemaCase[] } | null;
}

export interface SchemaCase {
  values: readonly (string | number | boolean)[];
  schema: ObjectSchema;
}

const PLAIN: Schema = { kind: 'plain' };
const UNKNOWN: Schema = { kind: 'unknown' };
const INT: Schema = { kind: 'int' };

const DEFERRED =
  ts.TypeFlags.TypeParameter |
  ts.TypeFlags.IndexedAccess |
  ts.TypeFlags.Conditional |
  ts.TypeFlags.Substitution;

export class SchemaReader {
  private readonly source: TypeSource;
  private readonly objects = new Map<string, ObjectSchema>();

  constructor(source: TypeSource) {
    this.source = source;
  }

  read(type: ts.Type): Schema {
    return this.ofParts([type]);
  }

  /** The schema of a value that has one of these types. */
  private ofParts(types: readonly ts.Type[]): Schema {
    const nullish =
      ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void;
    const parts = types
      .flatMap((t) => (t.isUnionType() ? t.getTypes() : [t]))
      .filter((t) => !(t.flags & nullish));
    const numbers = parts.filter((t) => numberName(t) !== null);
    const objects = parts.filter((t) => this.isObject(t));
    const others = parts.filter(
      (t) => !numbers.includes(t) && !objects.includes(t),
    );
    const arrays = others.filter((t) => this.isArray(t));
    const schemas = [
      ...(numbers.length > 0 ? [ofNumbers(numbers, types.length > 1)] : []),
      ...(arrays.length > 0 ? [this.ofArrays(arrays)] : []),
      ...others.filter((t) => !arrays.includes(t)).map((t) => this.ofOther(t)),
      ...(objects.length > 0 ? [this.object(objects)] : []),
    ].filter((s) => s.kind !== 'plain');
    if (schemas.length === 0) return PLAIN;
    if (schemas.length === 1) return schemas[0]!;
    // An array and a tuple, or an object and a dictionary, look alike in JSON.
    const isArray = (s: Schema) => s.kind === 'array' || s.kind === 'tuple';
    const isDictionary = (s: Schema) =>
      s.kind === 'record' || s.kind === 'object';
    const isAmbiguous = (alike: Schema[]) =>
      alike.length > 1 && alike.some((s) => needsWork(s));
    return schemas.some((s) => s.kind === 'unknown') ||
      isAmbiguous(schemas.filter(isArray)) ||
      isAmbiguous(schemas.filter(isDictionary))
      ? UNKNOWN
      : { kind: 'union', parts: schemas };
  }

  private isArray(type: ts.Type): boolean {
    return !type.isTupleType() && this.source.ctx.checker.isArrayType(type);
  }

  private ofArrays(types: readonly ts.Type[]): Schema {
    const { checker } = this.source.ctx;
    const elements = types.flatMap((t) =>
      checker.getTypeArguments(t as ts.TypeReference).slice(0, 1),
    );
    const element = this.ofParts(elements);
    const names = new Set(elements.map((t) => this.gdName(t)));
    const gd = names.size === 1 ? [...names][0]! : null;
    return element.kind === 'plain' && gd === null
      ? PLAIN
      : { kind: 'array', element, gd };
  }

  private isObject(type: ts.Type): boolean {
    const { checker, registry } = this.source.ctx;
    return (
      !isDictionaryAlias(type) &&
      !this.indexOf(type) &&
      isPlainObjectType(type, checker, registry) &&
      type.getProperties().some((p) => !isEngineMember(p))
    );
  }

  private ofOther(type: ts.Type): Schema {
    if (type.flags & DEFERRED) return UNKNOWN;
    const { checker } = this.source.ctx;
    if (type.isTupleType()) return this.ofTuple(type as ts.TupleTypeReference);
    const index = this.indexOf(type);
    if (!index) return PLAIN;
    if (!isDictionaryAlias(type)) {
      return this.ofRecord(index.keyType, index.valueType, false);
    }
    // Any key of it may be missing, which its values say with `undefined`.
    const value = checker.getNonNullableType(index.valueType);
    return this.ofRecord(index.keyType, value, true);
  }

  private indexOf(type: ts.Type): ts.IndexInfo | undefined {
    if (!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) {
      return undefined;
    }
    const { checker, registry } = this.source.ctx;
    if (checker.isArrayType(type) || type.isTupleType()) return undefined;
    if (!isPlainObjectType(type, checker, registry)) return undefined;
    return checker.getIndexInfosOfType(type)[0];
  }

  private ofRecord(key: ts.Type, value: ts.Type, isTyped: boolean): Schema {
    const name = numberName(key);
    const keys = name === null ? 'string' : name === 'int' ? 'int' : 'number';
    const schema = this.read(value);
    const types = [this.gdName(key), this.gdName(value)] as const;
    const gd =
      isTyped && types[0] !== null && types[1] !== null
        ? ([types[0], types[1]] as const)
        : null;
    return schema.kind === 'plain' && keys === 'string' && gd === null
      ? PLAIN
      : { kind: 'record', keys, value: schema, gd };
  }

  private ofTuple(type: ts.TupleTypeReference): Schema {
    const { checker } = this.source.ctx;
    const { elementFlags } = type.getTarget();
    const types = checker.getTypeArguments(type);
    const elements: Schema[] = [];
    for (const [i, element] of types.entries()) {
      const schema = this.read(element);
      const flags = elementFlags[i] ?? 0;
      if (flags & ts.ElementFlags.Variadic) return UNKNOWN;
      if (flags & ts.ElementFlags.Rest) {
        // What follows a rest element has no fixed place.
        const isLast = i === types.length - 1;
        if (!isLast) return this.allPlain(types) ? PLAIN : UNKNOWN;
        return schema.kind === 'plain' && allArePlain(elements)
          ? PLAIN
          : { kind: 'tuple', elements, rest: schema };
      }
      elements.push(schema);
    }
    return allArePlain(elements)
      ? PLAIN
      : { kind: 'tuple', elements, rest: null };
  }

  private allPlain(types: readonly ts.Type[]): boolean {
    return types.every((t) => this.read(t).kind === 'plain');
  }

  private object(types: readonly ts.Type[]): ObjectSchema {
    const key = types
      .map((t) => t.id)
      .sort((a, b) => a - b)
      .join('|');
    const known = this.objects.get(key);
    if (known) return known;
    const schema: ObjectSchema = {
      kind: 'object',
      types,
      properties: new Map(),
      numberKeys: [],
      cases: null,
    };
    this.objects.set(key, schema);
    const names = new Map<string, ts.Type[]>();
    const { checker } = this.source.ctx;
    for (const type of types) {
      for (const property of type.getProperties()) {
        if (isEngineMember(property)) continue;
        const known = names.get(property.name) ?? [];
        names.set(property.name, [...known, checker.getTypeOfSymbol(property)]);
      }
    }
    schema.numberKeys = [...names.keys()].filter((n) => /^\d+$/.test(n));
    for (const [name, parts] of names) {
      schema.properties.set(name, this.ofParts(parts));
    }
    const isUnclear = [...schema.properties.values()].some(
      (s) => s.kind === 'unknown',
    );
    if (types.length > 1 && isUnclear) schema.cases = this.casesOf(types);
    return schema;
  }

  /** `{ v: 1, … } | { v: 2, … }`: the property with a literal in every member. */
  private casesOf(types: readonly ts.Type[]): ObjectSchema['cases'] {
    const { checker } = this.source.ctx;
    for (const { name } of types[0]!.getProperties()) {
      const values = types.map((type) => {
        const property = type.getProperty(name);
        return property && literalsOf(checker.getTypeOfSymbol(property));
      });
      if (!values.every((v) => v !== undefined && v !== null)) continue;
      const all = values.flat();
      if (new Set(all).size !== all.length) continue;
      return {
        property: name,
        members: types.map((type, i) => ({
          values: values[i]!,
          schema: this.object([type]),
        })),
      };
    }
    return null;
  }

  /** The name GDScript has for a type JSON can hold, as an element type. */
  private gdName(type: ts.Type): string | null {
    const parts = type.isUnionType() ? type.getTypes() : [type];
    const all = (flag: ts.TypeFlags) => parts.every((p) => p.flags & flag);
    if (all(ts.TypeFlags.StringLike)) return 'String';
    if (all(ts.TypeFlags.BooleanLike)) return 'bool';
    const number = numberName(type);
    if (
      parts.some((p) => p.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined))
    )
      return null;
    if (number !== null) {
      if (all(ts.TypeFlags.EnumLike) || number === 'int') return 'int';
      return all(ts.TypeFlags.NumberLiteral) ? null : 'float';
    }
    if (parts.length > 1) return null;
    const { checker } = this.source.ctx;
    if (checker.isArrayType(type) || type.isTupleType()) return 'Array';
    return isDictionaryAlias(type) ||
      type.getSymbol()?.name === 'UntypedDictionary'
      ? 'Dictionary'
      : null;
  }
}

/**
 * An int when every number is one. `int | float` stays what JSON has: whatever
 * is done with it works for both. But where one member of a union has an `int`
 * and another a `float`, the code that knows the member relies on it.
 */
function ofNumbers(types: readonly ts.Type[], isMerged: boolean): Schema {
  const isInt = types.map(
    (t) =>
      numberName(t) === 'int' ||
      !!(t.flags & ts.TypeFlags.EnumLike) ||
      (t.isNumberLiteralType() && Number.isInteger(t.value)),
  );
  if (isInt.every(Boolean)) return INT;
  return isMerged && isInt.some(Boolean) ? UNKNOWN : PLAIN;
}

function literalsOf(type: ts.Type): (string | number | boolean)[] | null {
  const parts = type.isUnionType() ? type.getTypes() : [type];
  const values = parts.map((p) =>
    p.isStringLiteralType() || p.isNumberLiteralType()
      ? p.value
      : p.flags & ts.TypeFlags.BooleanLiteral
        ? p.isBooleanLiteralType() && p.value
        : null,
  );
  return values.every((v) => v !== null) ? values : null;
}

/** `Dictionary<K, V>`. The type of a property has lost that name. */
function isDictionaryAlias(type: ts.Type): boolean {
  if (type.getAliasSymbol()?.name === 'Dictionary') return true;
  return ts
    .getDeclarations(type.getSymbol())
    .some(
      (d) =>
        isAmbient(d) &&
        ts.findAncestor(d, ts.isTypeAliasDeclaration)?.name.text ===
          'Dictionary',
    );
}

/** The methods that every dictionary has. */
function isEngineMember(property: ts.Symbol): boolean {
  const declarations = ts.getDeclarations(property);
  return (
    declarations.length > 0 &&
    declarations.every(
      (d) => isAmbient(d) && ts.isMethodSignatureDeclaration(d),
    )
  );
}

function allArePlain(schemas: readonly Schema[]): boolean {
  return schemas.every((s) => s.kind === 'plain');
}

/** Whether there is anything to convert, or to warn about. */
export function needsWork(schema: Schema, seen = new Set<Schema>()): boolean {
  if (seen.has(schema)) return false;
  seen.add(schema);
  const some = (parts: Iterable<Schema>) =>
    [...parts].some((s) => needsWork(s, seen));
  switch (schema.kind) {
    case 'plain':
      return false;
    case 'array':
      return schema.gd !== null || some([schema.element]);
    case 'tuple':
      return some([...schema.elements, ...(schema.rest ? [schema.rest] : [])]);
    case 'record':
      return (
        schema.keys !== 'string' || schema.gd !== null || some([schema.value])
      );
    case 'union':
      return some(schema.parts);
    case 'object':
      return schema.numberKeys.length > 0 || some(schema.properties.values());
    default:
      return true;
  }
}

/** Whether a part of it can't be converted, as nothing tells what it is. */
export function isUnclear(schema: Schema, seen = new Set<Schema>()): boolean {
  if (seen.has(schema)) return false;
  seen.add(schema);
  switch (schema.kind) {
    case 'unknown':
      return true;
    case 'array':
      return isUnclear(schema.element, seen);
    case 'record':
      return isUnclear(schema.value, seen);
    case 'tuple':
      return [...schema.elements, ...(schema.rest ? [schema.rest] : [])].some(
        (s) => isUnclear(s, seen),
      );
    case 'union':
      return schema.parts.some((s) => isUnclear(s, seen));
    case 'object':
      return schema.cases
        ? schema.cases.members.some((m) => isUnclear(m.schema, seen))
        : [...schema.properties.values()].some((s) => isUnclear(s, seen));
    default:
      return false;
  }
}
