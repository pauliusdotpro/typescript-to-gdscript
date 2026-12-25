/** The types of the generated programs, and what their values are in Godot. */

export type Type =
  | { kind: 'int' }
  | { kind: 'float' }
  | { kind: 'string' }
  | { kind: 'bool' }
  | { kind: 'vector' }
  | { kind: 'array'; element: Type }
  | { kind: 'dictionary'; value: Type }
  | { kind: 'shape'; name: string; members: Record<string, Type> };

/** An int is a bigint, so that `1` and `1.0` stay apart as they do in Godot. */
export type Value =
  | bigint
  | number
  | string
  | boolean
  | null
  | Vector
  | Value[]
  | Map<string, Value>;

export class Vector {
  x: number;
  y: number;

  constructor(x: number, y: number) {
    // Godot keeps the parts of a vector in 32 bits.
    this.x = Math.fround(x);
    this.y = Math.fround(y);
  }
}

export const INT: Type = { kind: 'int' };
export const FLOAT: Type = { kind: 'float' };
export const STRING: Type = { kind: 'string' };
export const BOOL: Type = { kind: 'bool' };
export const VECTOR: Type = { kind: 'vector' };
export const arrayOf = (element: Type): Type => ({ kind: 'array', element });
export const dictionaryOf = (value: Type): Type => ({
  kind: 'dictionary',
  value,
});

export const WAVE: Type = {
  kind: 'shape',
  name: 'Wave',
  members: {
    count: INT,
    interval: FLOAT,
    title: STRING,
    weights: arrayOf(FLOAT),
    drops: dictionaryOf(INT),
  },
};

export const PLAN: Type = {
  kind: 'shape',
  name: 'Plan',
  members: { first: WAVE, at: VECTOR, ids: arrayOf(INT) },
};

/** The types that go from place to place. */
export const TYPES: readonly Type[] = [
  INT,
  FLOAT,
  STRING,
  VECTOR,
  arrayOf(INT),
  arrayOf(FLOAT),
  arrayOf(STRING),
  dictionaryOf(INT),
  dictionaryOf(FLOAT),
  dictionaryOf(VECTOR),
  dictionaryOf(arrayOf(FLOAT)),
  arrayOf(arrayOf(INT)),
  arrayOf(dictionaryOf(INT)),
  WAVE,
  PLAN,
  arrayOf(WAVE),
];

/** Also the name of what belongs to the type: `take_array_int`. */
export function typeName(type: Type): string {
  switch (type.kind) {
    case 'array':
      return `array_${typeName(type.element)}`;
    case 'dictionary':
      return `dictionary_${typeName(type.value)}`;
    case 'shape':
      return type.name.toLowerCase();
    default:
      return type.kind;
  }
}

export function sameType(a: Type, b: Type): boolean {
  return typeName(a) === typeName(b);
}

export function written(type: Type): string {
  switch (type.kind) {
    case 'bool':
      return 'boolean';
    case 'vector':
      return 'Vector2';
    case 'array':
      return `${written(type.element)}[]`;
    case 'dictionary':
      return `Dictionary<string, ${written(type.value)}>`;
    case 'shape':
      return type.name;
    default:
      return type.kind;
  }
}

/** A value type is copied where it goes, everything else is shared. */
export function passed<T extends Value>(value: T): T | Vector {
  return value instanceof Vector ? new Vector(value.x, value.y) : value;
}

/** What `tag()` of a generated class gives for a value. */
export function tagged(value: Value): unknown {
  if (typeof value === 'bigint') return `int ${value}`;
  if (typeof value === 'number') return value === 0 ? 0 : value;
  if (value instanceof Vector)
    return { x: tagged(value.x), y: tagged(value.y) };
  if (Array.isArray(value)) return value.map(tagged);
  if (value instanceof Map) {
    return Object.fromEntries([...value].map(([k, v]) => [k, tagged(v)]));
  }
  return value;
}

/** The TypeScript of that `tag()`. */
export const TAG_METHOD = `
  tag(value: any): unknown {
    if (gd.is(value, int)) return 'int ' + str(value);
    if (gd.typeof(value) === Variant.Type.TYPE_VECTOR2) {
      return { x: value.x, y: value.y };
    }
    if (gd.typeof(value) === Variant.Type.TYPE_ARRAY) {
      return value.map((element: any) => this.tag(element));
    }
    if (gd.typeof(value) !== Variant.Type.TYPE_DICTIONARY) return value;
    const copy: Dictionary = {};
    for (const key of value.keys()) copy[key] = this.tag(value[key]);
    return copy;
  }`;
