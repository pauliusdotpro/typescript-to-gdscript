import * as ts from '../../typescript/index.ts';
import { isAmbient } from '../common/gd-names.ts';
import { isDictionaryType } from './dictionary-keys.ts';
import { isArrayLikeType } from './diagnostics.ts';
import type { TransformContext } from '../common/index.ts';

/**
 * What a value of a type is while the game runs, as far as Godot's `==`,
 * `is_same` and `str` tell values apart. `name` stands for a `StringName`,
 * which the typings call `String`, and a value type goes by its own name.
 */
export type ValueKind =
  | 'null'
  | 'undefined'
  | 'number'
  | 'bool'
  | 'string'
  | 'name'
  | 'array'
  | 'dictionary'
  | 'function'
  | 'object'
  /** TypeScript's `object`: a class, an array or a dictionary. */
  | 'reference'
  | 'unknown'
  | `value ${string}`
  | `packed ${string}`;

/** What it takes to look at a type, without a conversion going on. */
export interface TypeSource {
  readonly ctx: Pick<TransformContext, 'checker' | 'registry'>;
}

export function valueKinds(t: TypeSource, type: ts.Type): Set<ValueKind> {
  const parts = type.isUnionType() ? type.getTypes() : [type];
  return new Set(parts.map((part) => kindOf(t, part)));
}

function kindOf(t: TypeSource, type: ts.Type): ValueKind {
  const { flags } = type;
  if (flags & ts.TypeFlags.Null) return 'null';
  if (flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) return 'undefined';
  if (flags & ts.TypeFlags.NumberLike) return 'number';
  if (flags & ts.TypeFlags.StringLike) return 'string';
  if (flags & ts.TypeFlags.BooleanLike) return 'bool';
  if (flags & ts.TypeFlags.NonPrimitive) return 'reference';
  if (type.isIntersectionType()) {
    const kinds = type.getTypes().map((part) => kindOf(t, part));
    const primitive = kinds.find((k) => /^(number|string|bool)$/.test(k));
    if (primitive) return primitive;
  }
  if (!(flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) {
    return 'unknown';
  }
  if (isArrayLikeType(type, t.ctx.checker)) return 'array';
  if (isDictionaryType(t, type)) return 'dictionary';
  if (ts.getCallSignatures(type).length > 0) return 'function';
  const symbol = type.getSymbol();
  const name = symbol?.name;
  if (
    name &&
    t.ctx.registry?.isConstructor(name) &&
    ts.getDeclarations(symbol).every(isAmbient)
  ) {
    if (name === 'String') return 'name';
    return name.startsWith('Packed') ? `packed ${name}` : `value ${name}`;
  }
  return ts.getDeclarations(symbol).some(ts.isClassDeclaration)
    ? 'object'
    : 'unknown';
}

/** Compared by identity in JavaScript and by content in Godot. */
export function isCollection(kind: ValueKind): boolean {
  return kind === 'array' || kind === 'dictionary' || kind.startsWith('packed');
}
