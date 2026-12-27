import {
  arrayOf,
  dictionaryOf,
  FLOAT,
  INT,
  passed,
  sameType,
  STRING,
  typeName,
  Vector,
  WAVE,
  written,
  type Type,
  type Value,
} from './values.ts';

/** How tight an expression is, so that it gets the parentheses it needs. */
const Level = {
  Conditional: 0,
  Or: 1,
  And: 2,
  Compare: 3,
  BitOr: 4,
  BitAnd: 5,
  Shift: 6,
  Add: 7,
  Multiply: 8,
  Unary: 9,
  Postfix: 10,
} as const;

/** A piece of TypeScript, and the value it has where it is written. */
export interface Expression<V extends Value = Value> {
  text: string;
  value: V;
  level: number;
}

/** Something a value is stored in: a field, a local, an element. */
export interface Place {
  text: string;
  type: Type;
  writable: boolean;
  get(): Value;
  set(value: Value): void;
}

/** The same numbers on every machine. */
export function randomNumbers(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYS = ['a', 'b', 'c'];

/**
 * Writes expressions and computes them at the same time. A value has the kind
 * of number its type says, whatever way it took to get there.
 */
export class Expressions {
  places: Place[] = [];
  private readonly random: () => number;

  constructor(seed: number) {
    this.random = randomNumbers(seed);
  }

  below(n: number): number {
    return Math.floor(this.random() * n);
  }

  chance(probability: number): boolean {
    return this.random() < probability;
  }

  pick<T>(list: readonly T[]): T {
    return list[this.below(list.length)]!;
  }

  /** A value on its way into a place of this type. */
  into(type: Type, depth = 1): Expression {
    if (type.kind === 'float') return this.number(depth);
    if (depth > 0 && this.chance(0.12)) {
      const test = this.bool(0);
      const [yes, no] = [this.into(type, 0), this.into(type, 0)];
      return {
        text: `${this.group(test, Level.Or)} ? ${this.group(yes, Level.Or)} : ${this.group(no, Level.Or)}`,
        value: test.value ? yes.value : no.value,
        level: Level.Conditional,
      };
    }
    const read = this.chance(0.4) ? this.read(type) : null;
    if (read) return read;
    // Through a function, which gives back what it takes.
    if (depth > 0 && this.chance(0.12)) {
      const { text, value } = this.into(type, 0);
      return this.atom(`this.pass_${typeName(type)}(${text})`, value);
    }
    switch (type.kind) {
      case 'int': {
        const whole = this.int(depth);
        if (!this.chance(0.15)) return whole;
        // Straight into an `int`, a division needs no `int(...)`.
        const by = this.atom('3', 3n);
        return this.binary('/', Level.Multiply, whole, by, whole.value / 3n);
      }
      case 'bool':
        return this.bool(depth);
      case 'string':
        return this.string(depth);
      case 'vector': {
        const [x, y] = [this.number(0), this.number(0)];
        const value = new Vector(x.value, y.value);
        return this.atom(`Vector2(${x.text}, ${y.text})`, value);
      }
      case 'array':
        return this.array(type, depth);
      case 'dictionary':
        return this.dictionary(type, depth);
      case 'shape': {
        const members = Object.entries(type.members).map(
          ([key, member]) => [key, this.into(member, depth - 1)] as const,
        );
        return this.literal(members);
      }
    }
  }

  /** Reads a place of this type, if there is one. */
  read(type: Type): Expression | null {
    const place = this.find(type, false);
    if (!place) return null;
    const value = passed(place.get());
    if (this.chance(0.05)) {
      return this.atom(`(${place.text} as ${written(type)})`, value);
    }
    // One that may be null, or is said to be there.
    if (/[!\]]$/.test(place.text) && this.chance(0.3) && this.isFlat(type)) {
      const other = this.fallback(type);
      return this.atom(`(${place.text.replace(/!$/, '')} ?? ${other})`, value);
    }
    return this.atom(place.text, value);
  }

  private isFlat(type: Type): boolean {
    return !['shape', 'dictionary', 'bool'].includes(type.kind);
  }

  /** Never the value, as the place has one. */
  private fallback(type: Type): string {
    if (type.kind === 'array') return '[]';
    if (type.kind === 'vector') return 'Vector2.ZERO';
    if (type.kind === 'string') return "''";
    return this.pick(type.kind === 'int' ? ['0', '7'] : ['0.0', '.5']);
  }

  /** A place of this type, or one inside of another place. */
  find(type: Type, writable: boolean): Place | null {
    const fits = (p: Place) =>
      sameType(p.type, type) && (!writable || p.writable) && p.get() !== null;
    for (let tries = 0; tries < 12; tries++) {
      let place = this.pick(this.places);
      for (let depth = 0; depth < 4; depth++) {
        if (fits(place) && (depth > 0 || this.chance(0.6))) return place;
        const inner = this.inside(place);
        if (inner.length === 0) break;
        const direct = inner.filter((p) => sameType(p.type, type));
        place = this.pick(
          direct.length > 0 && this.chance(0.7) ? direct : inner,
        );
      }
    }
    return this.places.find(fits) ?? null;
  }

  private inside({ text, type, writable, get, set }: Place): Place[] {
    const value = get();
    const base = this.chance(0.1) ? `(${text})` : text;
    if (value instanceof Vector) {
      if (!writable) return [];
      return (['x', 'y'] as const).map((part) => ({
        text: this.chance(0.2)
          ? `(${text} as Vector2).${part}`
          : `${base}.${part}`,
        type: FLOAT,
        writable: true,
        get: () => (get() as Vector)[part],
        set: (v) => {
          const { x, y } = get() as Vector;
          const n = v as number;
          set(part === 'x' ? new Vector(n, y) : new Vector(x, n));
        },
      }));
    }
    if (Array.isArray(value) && type.kind === 'array') {
      return value.slice(0, 3).map((_, i) => ({
        text: `${base}[${i}]${this.chance(0.3) ? '!' : ''}`,
        type: type.element,
        writable: true,
        get: () => value[i]!,
        set: (v) => void (value[i] = v),
      }));
    }
    if (!(value instanceof Map)) return [];
    return [...value.keys()].map((key) => ({
      text:
        (this.chance(0.6) ? `${base}.${key}` : `${base}['${key}']`) +
        (type.kind === 'dictionary' ? '!' : ''),
      type:
        type.kind === 'shape'
          ? type.members[key]!
          : (type as { value: Type }).value,
      writable: true,
      get: () => value.get(key)!,
      set: (v) => void value.set(key, v),
    }));
  }

  // ---- Numbers ----

  int(depth: number): Expression<bigint> {
    if (depth <= 0 || this.chance(0.3)) {
      const read = this.chance(0.6) ? this.read(INT) : null;
      if (read) return read as Expression<bigint>;
      const text = this.pick(['0', '1', '2', '3', '7', '0x1f', '0b101', '1_0']);
      return this.atom(text, BigInt(text.replaceAll('_', '')));
    }
    const a = this.int(depth - 1);
    const b = this.int(depth - 1);
    const wrap = (value: bigint) => BigInt.asIntN(64, value);
    // Not too big, as JavaScript shifts and multiplies in another way.
    const low = this.binary(
      '&',
      Level.BitAnd,
      a,
      this.atom('63', 63n),
      a.value & 63n,
    );
    return this.pick<() => Expression<bigint>>([
      () => this.binary('+', Level.Add, a, b, wrap(a.value + b.value)),
      () => this.binary('-', Level.Add, a, b, wrap(a.value - b.value)),
      () => this.binary('*', Level.Multiply, a, b, wrap(a.value * b.value)),
      () => {
        const half = this.binary(
          '/',
          Level.Multiply,
          a,
          this.atom('2', 2n),
          a.value / 2n,
        );
        return this.atom(`int(${half.text})`, half.value);
      },
      () =>
        this.binary('%', Level.Multiply, a, this.atom('5', 5n), a.value % 5n),
      () => this.binary('|', Level.BitOr, a, b, a.value | b.value),
      () => low,
      () =>
        this.binary(
          '<<',
          Level.Shift,
          low,
          this.atom('2', 2n),
          low.value << 2n,
        ),
      // There is no `-0` in the model.
      () => (a.value === 0n ? a : this.unary('-', a, wrap(-a.value))),
      () => this.unary('~', a, ~a.value),
      () => this.unary('+', a, a.value),
      () => {
        const list = this.read(arrayOf(this.pick([INT, FLOAT, STRING])));
        if (!list) return a;
        const size = BigInt((list.value as Value[]).length);
        return this.atom(`${list.text}.size()`, size);
      },
    ])();
  }

  /** A number for a float: `3` counts as `3.0` there. */
  number(depth: number): Expression<number> {
    if (this.chance(0.5)) return this.float(depth);
    if (this.chance(0.5)) {
      const { text, value, level } = this.int(depth);
      return { text, value: Number(value), level };
    }
    const text = this.pick(['0', '1', '3', '5', '-1', '-3', '0x1f', '(7)']);
    const value = Number(text.replace(/[()]/g, ''));
    return { text, value, level: value < 0 ? Level.Unary : Level.Postfix };
  }

  /** An expression that is a float by itself. */
  float(depth: number): Expression<number> {
    if (depth <= 0 || this.chance(0.3)) {
      const read = this.chance(0.7) ? this.read(FLOAT) : null;
      if (read) return read as Expression<number>;
      const text = this.pick(['0.5', '1.5', '2.0', '1e1', '.25']);
      return this.atom(text, Number(text));
    }
    const a = this.float(depth - 1);
    if (!(Math.abs(a.value) < 1e6)) return this.atom('0.5', 0.5);
    const b = this.chance(0.5) ? this.float(depth - 1) : this.int(0);
    const other = Number(b.value);
    const call = (name: string, value: (n: number) => number) => {
      const n = this.number(depth - 1);
      return this.atom(`this.${name}(${n.text})`, value(n.value));
    };
    return this.pick<() => Expression<number>>([
      () => this.binary('+', Level.Add, a, b, a.value + other),
      () => this.binary('-', Level.Add, b, a, other - a.value),
      () =>
        this.binary('/', Level.Multiply, a, this.atom('2', 2n), a.value / 2),
      () => {
        // Two ints: TypeScript keeps the fraction.
        const n = this.int(depth - 1);
        const by = this.atom('4', 4n);
        return this.binary('/', Level.Multiply, n, by, Number(n.value) / 4);
      },
      () =>
        this.binary('%', Level.Multiply, a, this.atom('3', 3n), a.value % 3),
      () => this.unary('-', a, -a.value),
      () => call('half', (n) => n / 2),
      () => call('half_of', (n) => n / 2),
      () => call('half_or_none', (n) => n / 2),
      () => call('half_last', (n) => n / 2),
      () => call('halve', (n) => n / 2),
      () => {
        const wave = this.into(WAVE, 0);
        const interval = (wave.value as Map<string, Value>).get('interval');
        return this.atom(
          `this.half_interval(${wave.text})`,
          (interval as number) / 2,
        );
      },
    ])();
  }

  // ---- The other types ----

  bool(depth: number): Expression<boolean> {
    const [a, b] = [this.int(0), this.int(0)];
    // TypeScript refuses to compare two literals that differ.
    const left = this.atom(`int(${a.text})`, a.value);
    const compare = this.pick<() => Expression<boolean>>([
      () => this.binary('<', Level.Compare, left, b, a.value < b.value),
      () => this.binary('>=', Level.Compare, left, b, a.value >= b.value),
      () => this.binary('===', Level.Compare, left, b, a.value === b.value),
      () => this.binary('!==', Level.Compare, left, b, a.value !== b.value),
    ]);
    if (depth <= 0) return compare();
    const [p, q] = [this.bool(depth - 1), this.bool(depth - 1)];
    return this.pick<() => Expression<boolean>>([
      compare,
      () => this.binary('&&', Level.And, p, q, p.value && q.value),
      () => this.binary('||', Level.Or, p, q, p.value || q.value),
      () => this.unary('!', p, !p.value),
    ])();
  }

  string(depth: number): Expression<string> {
    const literal = () => {
      const [text, value] = this.pick([
        ["'a'", 'a'],
        ["'it\\'s'", "it's"],
        ['\'say "hi"\'', 'say "hi"'],
        ["'\\u0041#'", 'A#'],
        ["''", ''],
      ] as const);
      return this.atom<string>(text, value);
    };
    if (depth <= 0) return literal();
    const a = this.string(depth - 1);
    const n = this.int(depth - 1);
    return this.pick<() => Expression<string>>([
      literal,
      () => this.binary('+', Level.Add, a, literal(), ''),
      () => this.atom(`str(${n.text})`, String(n.value)),
      () => {
        const x = this.number(depth - 1);
        return this.atom(`\`\${${x.text}}\``, String(x.value + 0));
      },
      () =>
        this.atom(`\`\${${a.text}} #\${${n.text}}\``, `${a.value} #${n.value}`),
      () =>
        this.atom(
          `${this.group(a, Level.Postfix)}.to_upper()`,
          a.value.toUpperCase(),
        ),
    ])();
  }

  private array(type: Type & { kind: 'array' }, depth: number): Expression {
    const elements = Array.from({ length: 2 + this.below(2) }, () =>
      this.into(type.element, depth - 1),
    );
    const literal = this.atom(
      `[${elements.map((e) => e.text).join(', ')}]`,
      elements.map((e) => passed(e.value)),
    );
    const list = this.read(type);
    if (!list) return literal;
    const values = list.value as Value[];
    const copy = this.pick([
      '.duplicate()',
      '.slice(0)',
      '.map((x) => x)',
      '.filter((x) => x !== null)',
    ]);
    return this.pick<() => Expression>([
      () => literal,
      () => literal,
      () => this.atom(`${list.text}${copy}`, values.map(passed)),
      () => {
        if (type.element.kind === 'int')
          return this.atom('range(3)', [0n, 1n, 2n]);
        const all = this.read(dictionaryOf(type.element));
        if (!all) return literal;
        const found = [...(all.value as Map<string, Value>).values()];
        return this.atom(`${all.text}.values()`, found.map(passed));
      },
    ])();
  }

  private dictionary(
    type: Type & { kind: 'dictionary' },
    depth: number,
  ): Expression {
    const entries = KEYS.slice(0, 2 + this.below(2)).map(
      (key) => [key, this.into(type.value, depth - 1)] as const,
    );
    if (this.chance(0.2)) {
      const pairs = entries.map(([key, { text }]) => `['${key}', ${text}]`);
      return this.atom(
        `gd.dict([${pairs.join(', ')}])`,
        this.literal(entries).value,
      );
    }
    const all = this.chance(0.2) ? this.read(type) : null;
    if (!all) return this.literal(entries);
    const copied = [...(all.value as Map<string, Value>)].map(
      ([key, value]) => [key, passed(value)] as const,
    );
    return this.atom(`${all.text}.duplicate()`, new Map(copied));
  }

  private literal(
    entries: readonly (readonly [string, Expression])[],
  ): Expression {
    const members = entries.map(([key, { text }]) =>
      this.chance(0.2) ? `'${key}': ${text}` : `${key}: ${text}`,
    );
    return this.atom(
      `{ ${members.join(', ')} }`,
      new Map(entries.map(([key, { value }]) => [key, passed(value)])),
    );
  }

  // ---- Text ----

  atom<V extends Value>(text: string, value: V): Expression<V> {
    return { text, value, level: Level.Postfix };
  }

  private group({ text, level }: Expression, atLeast: number): string {
    return level < atLeast || this.chance(0.06) ? `(${text})` : text;
  }

  private binary<V extends Value>(
    operator: string,
    level: number,
    a: Expression,
    b: Expression,
    value: V,
  ): Expression<V> {
    const text = `${this.group(a, level)} ${operator} ${this.group(b, level + 1)}`;
    // Only strings are added without a value of their own.
    const sum =
      typeof a.value === 'string' ? `${a.value}${b.value as string}` : value;
    return { text, value: sum as V, level };
  }

  private unary<V extends Value>(
    operator: string,
    a: Expression,
    value: V,
  ): Expression<V> {
    const operand = this.group(a, Level.Unary);
    const space = operand.startsWith(operator) ? ' ' : '';
    return { text: `${operator}${space}${operand}`, value, level: Level.Unary };
  }
}
