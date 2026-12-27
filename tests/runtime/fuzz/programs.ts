import { toCase, type Case } from '../case.ts';
import { Expressions, type Expression, type Place } from './expressions.ts';
import {
  arrayOf,
  dictionaryOf,
  FLOAT,
  INT,
  PLAN,
  passed,
  STRING,
  TAG_METHOD,
  tagged,
  typeName,
  TYPES,
  WAVE,
  written,
  type Type,
  type Value,
} from './values.ts';

/** Members every program has. They call each other and hold what they get. */
const MEMBERS = `
  log: unknown[] = [];
  hit = gd.signal<[amount: float, ids: int[], drops: Dictionary<string, int>]>();
  halve: (n: float) => float = (n) => n / 2;
  half(n: float): float { return n / 2; }
  half_of(n = 1.5) { return n / 2; }
  half_or_none(n?: float): float { return n != null ? n / 2 : 0; }
  half_last(...all: float[]): float { return all[all.size() - 1]! / 2; }
  half_interval(wave: Wave): float { return wave.interval / 2; }
  note(value: unknown) { this.log.append(this.tag(value)); }
${TYPES.map((type) => {
  const [name, text] = [typeName(type), written(type)];
  return `  pass_${name}(value: ${text}): ${text} { return value; }
  maybe_${name}(value: ${text}, there: boolean): ${text} | null { return there ? value : null; }`;
}).join('\n')}
${TAG_METHOD}`;

const SHAPES = `${[WAVE, PLAN]
  .map((shape) => {
    const { name, members } = shape as Type & { kind: 'shape' };
    const fields = Object.entries(members).map(
      ([key, type]) => `${key}: ${written(type)}`,
    );
    return `type ${name} = { ${fields.join('; ')} };`;
  })
  .join('\n')}`;

/** A first value for a static field, which can't do without. */
function emptyOf(type: string): string {
  if (/^(int|float|number)$/.test(type)) return '0';
  if (type === 'string') return "''";
  if (type === 'boolean') return 'false';
  if (type === 'Vector2') return 'Vector2.ZERO';
  return type.endsWith(']') ? '[]' : `{} as ${type}`;
}

/** Ways a field is declared, with the code that gives it its first value. */
const FIELDS: readonly {
  declare: (name: string, type: string) => string;
  read?: string;
}[] = [
  { declare: (name, type) => `${name}!: ${type};` },
  {
    declare: (name, type) => `static ${name}: ${type} = ${emptyOf(type)};`,
    read: '$C.$',
  },
  { declare: (name, type) => `${name}?: ${type};`, read: 'this.$!' },
  {
    declare: (name, type) => `${name}: ${type} | null = null;`,
    read: 'this.$!',
  },
  {
    declare: (name, type) => `
  _${name}!: ${type};
  get ${name}(): ${type} { return this._${name}; }
  set ${name}(value: ${type}) { this._${name} = value; }`,
  },
  {
    declare: (name, type) => `
  get ${name}(): ${type} { return this.${name}; }
  set ${name}(${name}: ${type}) { this.${name} = ${name}; }`,
  },
];

class ProgramWriter extends Expressions {
  private readonly lines: string[] = [];
  private readonly fields: string[] = [];
  private readonly log: unknown[] = [];
  private locals = 0;

  write(id: string, statements: number): Case {
    for (const type of TYPES) if (this.chance(0.7)) this.field(type);
    this.variable('speed', FLOAT, 200, 'speed = 200.0;');
    for (let i = 0; i < statements; i++) this.statement(0);
    for (const place of this.places) {
      this.note({ text: place.text, value: place.get(), level: 0 });
    }
    return toCase(id, {
      top: SHAPES,
      members: `${MEMBERS}\n${this.fields.join('\n')}`,
      async: true,
      run: `${this.lines.join('\n')}\nreturn this.log;`,
      js: false,
      expect: this.log,
    });
  }

  private field(type: Type): void {
    const name = `f_${typeName(type)}`;
    const form = this.pick(FIELDS);
    const text = (form.read ?? 'this.$').replace(/\$(?!C)/, name);
    const first = this.places.length > 0 ? this.into(type) : null;
    // The first one has nothing to read, so it starts from a literal.
    const value = first ?? this.literalOf(type);
    this.fields.push(`  ${form.declare(name, written(type))}`);
    this.lines.push(`${text.replace(/!$/, '')} = ${value.text};`);
    this.place(text, type, passed(value.value), true);
  }

  private literalOf(type: Type): Expression {
    this.places = [this.place('0', INT, 0n, false)];
    const value = this.into(type, 1);
    this.places = [];
    return value;
  }

  private variable(name: string, type: Type, value: Value, code: string): void {
    this.fields.push(`  ${code}`);
    this.place(`this.${name}`, type, value, true);
  }

  private place(
    text: string,
    type: Type,
    value: Value,
    writable: boolean,
  ): Place {
    const place: Place = {
      text,
      type,
      writable,
      get: () => value,
      set: (next) => void (value = next),
    };
    this.places.push(place);
    return place;
  }

  private note({ text, value }: Expression): void {
    this.lines.push(`this.note(${text});`);
    this.log.push(tagged(value));
  }

  private local(type: Type, declaration: string, value: Expression): Place {
    const name = `v${this.locals++}`;
    const code = declaration.replace('$', name);
    this.lines.push(`${code} = ${value.text};`);
    const writable = declaration.startsWith('let');
    return this.place(name, type, passed(value.value), writable);
  }

  private statement(depth: number): void {
    const kinds: (() => void)[] = [
      () => this.declaration(),
      () => this.inferredFloat(),
      () => this.assignment(),
      () => this.assignment(),
      () => this.assignment(),
      () => this.compound(),
      () => this.stored(),
      () => this.stored(),
      () => this.note(this.float(2)),
      () => this.note(this.float(2)),
      () => this.note(this.int(3)),
      () => this.note(this.bool(2)),
      () => this.note(this.string(2)),
      () => this.append(),
      () => this.emit(),
      () => this.json(),
      () => this.coroutine(),
      () => this.closure(),
      () => this.closure(),
    ];
    if (depth < 2) {
      kinds.push(
        () => this.condition(depth),
        () => this.loop(depth),
        () => this.choice(depth),
      );
    }
    this.pick(kinds)();
  }

  private declaration(): void {
    const type = this.pick(TYPES);
    const keyword = this.pick(['const', 'let']);
    const read = this.chance(0.4) ? this.read(type) : null;
    if (read) this.local(type, `const $`, read);
    else this.local(type, `${keyword} $: ${written(type)}`, this.into(type, 2));
  }

  /** `let v = 1.5; v = 3;` stays a float. */
  private inferredFloat(): void {
    const place = this.local(FLOAT, 'let $', this.float(1));
    const { text, value } = this.number(0);
    if (text.includes(place.text)) return;
    this.lines.push(`${place.text} = ${text};`);
    place.set(value);
    const half = (value / 2) as Value;
    this.note({ text: `${place.text} / 2`, value: half, level: 0 });
  }

  private assignment(): void {
    const type = this.pick(TYPES);
    const place = this.find(type, true);
    if (!place) return;
    const { text, value } = this.into(type, 2);
    this.lines.push(`${place.text} = ${text};`);
    place.set(passed(value));
  }

  /** `const v: T = (this.f = x)`, and `v ??= x` of one that may be null. */
  private stored(): void {
    const type = this.pick(TYPES);
    const { text, value } = this.into(type, 1);
    const name = `v${this.locals++}`;
    if (this.chance(0.5)) {
      const other = this.into(type, 1);
      const isThere = this.chance(0.5);
      this.lines.push(
        `let ${name}: ${written(type)} | null = this.maybe_${typeName(type)}(${text}, ${isThere});`,
        `${name} ??= ${other.text};`,
      );
      // TypeScript may still take `null` for possible.
      const kept = passed(isThere ? value : other.value);
      this.place(`${name}!`, type, kept, true);
      return;
    }
    const place = this.find(type, true);
    if (!place) return;
    this.lines.push(
      `const ${name}: ${written(type)} = (${place.text} = ${text});`,
    );
    place.set(passed(value));
    this.place(name, type, passed(value), false);
  }

  private compound(): void {
    const type = this.pick([INT, FLOAT]);
    const place = this.find(type, true);
    if (!place) return;
    const current = place.get() as bigint | number;
    if (typeof current === 'bigint') {
      const { text, value } = this.int(1);
      const sum = BigInt.asIntN(64, current + value);
      const [code, next] = this.pick([
        [`${place.text} += ${text}`, sum],
        [`${place.text}++`, BigInt.asIntN(64, current + 1n)],
      ] as const);
      this.lines.push(`${code};`);
      place.set(next);
    } else {
      const { text, value } = this.number(1);
      if (Math.abs(current) > 1e6 || Math.abs(value) > 1e6) return;
      this.lines.push(`${place.text} -= ${text};`);
      place.set(current - value);
    }
  }

  private append(): void {
    const type = this.pick([INT, FLOAT, WAVE, arrayOf(INT)]);
    const list = this.find(arrayOf(type), false);
    const values = list?.get() as Value[] | undefined;
    if (!list || !values || values.length > 30) return;
    const { text, value } = this.into(type, 1);
    this.lines.push(`${list.text}.append(${text});`);
    values.push(passed(value));
  }

  /** The handler is a lambda, so only the signal says what it is given. */
  private emit(): void {
    const amount = this.number(1);
    const ids = this.into(arrayOf(INT));
    const drops = this.into(dictionaryOf(INT));
    const handler = `h${this.locals++}`;
    const kept = this.find(arrayOf(INT), true);
    this.lines.push(
      `const ${handler} = (amount: float, ids: int[], drops: Dictionary<string, int>) => {`,
      '  this.note(amount / 2);',
      ...(kept && kept.text.startsWith('this.')
        ? [`  ${kept.text} = ids;`]
        : []),
      '  this.note(ids);',
      '  this.note(drops);',
      '};',
      `this.hit.connect(${handler});`,
      `this.hit.emit(${amount.text}, ${ids.text}, ${drops.text});`,
      `this.hit.disconnect(${handler});`,
    );
    this.log.push(tagged(amount.value / 2));
    if (kept?.text.startsWith('this.')) kept.set(ids.value);
    this.log.push(tagged(ids.value), tagged(drops.value));
  }

  /** JSON has floats only, and no typed arrays; `assign` converts. */
  private json(): void {
    const list = this.find(arrayOf(INT), false);
    if (!list) return;
    const values = [1 + this.below(5), this.below(9)];
    const name = `v${this.locals++}`;
    this.lines.push(
      `const ${name} = JSON.parse_string('{"ids": [${values.join(', ')}]}') as { ids: int[] };`,
      `${list.text}.assign(${name}.ids);`,
    );
    const target = list.get() as Value[];
    target.splice(0, target.length, ...values.map(BigInt));
  }

  /** A lambda writes to what is around it, and another one reads it later. */
  private closure(): void {
    const type = this.pick(TYPES);
    const place = this.find(type, true);
    if (!place) return;
    const [write, read] = [`v${this.locals++}`, `v${this.locals++}`];
    const { text, value } = this.into(type, 1);
    this.lines.push(
      `const ${read} = () => ${place.text};`,
      `const ${write} = () => { ${place.text} = ${text}; };`,
      `this.note(${read}());`,
      `${write}();`,
      `this.note(${read}());`,
    );
    this.log.push(tagged(place.get()));
    place.set(passed(value));
    this.log.push(tagged(place.get()));
  }

  private coroutine(): void {
    const { text, value } = this.number(1);
    const name = `v${this.locals++}`;
    this.lines.push(
      `const ${name} = async (n: float): Promise<float> => {`,
      '  await (Engine.get_main_loop() as SceneTree).process_frame;',
      '  return n / 2;',
      '};',
    );
    this.note({ text: `await ${name}(${text})`, value: value / 2, level: 0 });
  }

  // ---- Blocks ----

  /**
   * Statements in a block of their own. Only the ones that run count, so what
   * the others do is taken back.
   */
  private block(depth: number, runs: boolean): void {
    const places = [...this.places];
    const values = places.map((place) => place.get());
    const logged = this.log.length;
    // A block that doesn't run can't change what is shared.
    const count = runs ? 1 + this.below(2) : 1;
    for (let i = 0; i < count; i++) {
      if (runs) this.statement(depth + 1);
      else this.note(this.float(1));
    }
    this.places = places;
    if (runs) return;
    this.log.length = logged;
    places.forEach((place, i) => {
      if (place.writable) place.set(values[i]!);
    });
  }

  private condition(depth: number): void {
    const test = this.bool(1);
    this.lines.push(`if (${test.text}) {`);
    this.block(depth, test.value);
    this.lines.push('} else {');
    this.block(depth, !test.value);
    this.lines.push('}');
  }

  /** Loops share the name of their variable, as they do in most code. */
  private loop(depth: number): void {
    const list = this.read(arrayOf(this.pick([FLOAT, INT, STRING])));
    const values = list?.value as Value[] | undefined;
    if (list && values && values.length < 20 && this.chance(0.6)) {
      this.lines.push(`for (const x of ${list.text}) this.note([x]);`);
      for (const value of values) this.log.push([tagged(value)]);
      return;
    }
    const [from, step] = [this.below(3), 1 + this.below(2)];
    this.lines.push(
      `for (let i: int = ${from}; i < 6; i += ${step}) {`,
      `  if (i % 3 === ${depth}) continue;`,
      '  this.note(i);',
      '}',
    );
    for (let i = from; i < 6; i += step) {
      if (i % 3 !== depth) this.log.push(tagged(BigInt(i)));
    }
  }

  private choice(depth: number): void {
    const { text, value } = this.int(1);
    const taken = ((value % 3n) + 3n) % 3n;
    // A float finds a whole number, too.
    const kind = this.pick(['', ' * 1.0']);
    this.lines.push(`switch ((((${text}) % 3) + 3) % 3${kind}) {`);
    for (const option of [0n, 1n]) {
      this.lines.push(`case ${option}: {`);
      this.block(depth, option === taken);
      // A `break` in the middle leaves out what follows.
      const test = this.bool(1);
      if (this.below(3) === 0) {
        this.lines.push(`if (${test.text}) break;`);
        this.block(depth, option === taken && !test.value);
      }
      this.lines.push('break;', '}');
    }
    this.lines.push('default: {');
    this.block(depth, taken === 2n);
    this.lines.push('}', '}');
  }
}

export function writeProgram(seed: number, statements = 12): Case {
  return new ProgramWriter(seed).write(`fuzz_${seed}`, statements);
}
