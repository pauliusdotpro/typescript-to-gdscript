/**
 * Numbers as the checker sees them. The typings make `int` and `float` a
 * `number` with an optional key nobody sets, so that each stays itself through
 * `Pick`, `T[K]` and inference. To the checker that is an intersection, without
 * the flags of a number: ask here instead of testing `TypeFlags.NumberLike`.
 */

import * as ts from '../../typescript/index.ts';

/** `number` for a plain number, a literal and an enum. */
export type NumberName = 'int' | 'float' | 'number';

const names = new WeakMap<ts.Type, { name: NumberName | null }>();

/**
 * What a type calls its numbers, null for a type that is not only numbers.
 * `null` and `undefined` beside them don't count. `int | float` is a `number`.
 */
export function numberName(type: ts.Type): NumberName | null {
  if (type.flags & ts.TypeFlags.NumberLike) return 'number';
  if (!type.isUnionType() && !type.isIntersectionType()) return null;
  const known = names.get(type);
  if (known) return known.name;
  const name = type.isUnionType() ? nameOfUnion(type) : nameOfPart(type);
  names.set(type, { name });
  return name;
}

export function isNumberType(type: ts.Type): boolean {
  return numberName(type) !== null;
}

function nameOfUnion(type: ts.UnionType): NumberName | null {
  const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  const parts = type.getTypes().filter((part) => !(part.flags & nullish));
  if (parts.length === 0) return null;
  const found = new Set(parts.map(numberName));
  if (found.has(null)) return null;
  return found.size === 1 ? [...found][0]! : 'number';
}

function nameOfPart(type: ts.IntersectionType): NumberName | null {
  const parts = type.getTypes();
  if (!parts.some((part) => part.flags & ts.TypeFlags.NumberLike)) return null;
  const alias = type.getAliasSymbol()?.name;
  if (alias === 'int' || alias === 'float') return alias;
  const keys = parts
    .filter((part) => part.isObjectType())
    .flatMap((part) => part.getProperties().map((p) => p.name));
  if (keys.some((key) => key.startsWith('__@__int@'))) return 'int';
  if (keys.some((key) => key.startsWith('__@__float@'))) return 'float';
  return 'number';
}

/** True for a type made of the values of number enums, which are ints. */
export function isNumberEnum(type: ts.Type): boolean {
  const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  const parts = (type.isUnionType() ? type.getTypes() : [type]).filter(
    (part) => !(part.flags & nullish),
  );
  return (
    parts.length > 0 &&
    parts.every(
      (part) =>
        !!(part.flags & ts.TypeFlags.EnumLike) &&
        !!(part.flags & ts.TypeFlags.NumberLike),
    )
  );
}
