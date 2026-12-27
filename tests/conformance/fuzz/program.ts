import { writeHierarchy } from './hierarchy.ts';
import type { CaseSource } from '../../runtime/case.ts';
import { BASE, MODULE } from './files.ts';
import { MIXED_CLASSES } from './mixed-snippets.ts';
import { rearrange } from './layout.ts';
import { Random } from './random.ts';
import { SNIPPET_CLASSES, SNIPPET_MEMBERS } from './snippets.ts';
import { Statements } from './statements.ts';
import { TRAP_CLASSES, type TrapName } from './traps.ts';
import { TYPES, type Func, type Place, type Type } from './types.ts';

export interface Program {
  id: string;
  source: CaseSource;
  /** The known bugs in it. */
  traps: TrapName[];
}

/** What every program has: the trace, and values that TypeScript can't know. */
const HELPERS = `
static LOG: unknown[] = [];
static t<T>(id: int, value: T): T { $C.LOG.append([id, value]); return value; }
static t_a<T extends $C.A | null>(id: int, value: T): T { $C.LOG.append([id, value == null ? null : value.n]); return value; }
static t_f(id: int, value: (a: int) => int): (a: int) => int { $C.LOG.append([id, value(2)]); return value; }
static t_l(id: int, value: $C.A[]): $C.A[] { $C.LOG.append([id, value.map((v) => v.n)]); return value; }
static short(s: string): string { return len(s) > 20 ? 'long' : s; }
static same<T>(value: T): T { return value; }
static triple(a: int): int { return a * 3; }
static maybe(n: int): int | null { return n % 3 === 0 ? null : n; }
static maybe_a(n: int): $C.A | null { return n % 3 === 0 ? null : new $C.B(n); }
static maybe_l(n: int): int[] | null { return n % 3 === 0 ? null : n % 3 === 1 ? [] : [n]; }
static small(n: float): float { return n < 1000 && n > -1000 ? n : 0.5; }`;

const FIELD_NAMES = [
  'hp',
  'speed',
  'title',
  'open',
  'items',
  'data',
  'state',
  'target',
  'match_id',
  'value',
  'position',
  'level',
  'size',
  'index',
  'x',
  'n',
];

class ProgramWriter extends Statements {
  private readonly members: string[] = [];
  private names = 0;

  write(id: string): Program {
    const { random } = this;
    const hasModule = random.chance(0.4);
    const hasBase = random.chance(0.4);
    const module = hasModule ? this.useModule() : '';
    if (hasBase) this.useBase();
    const isAsync = random.chance(0.4);
    const hierarchy = random.chance(0.4) ? writeHierarchy(random.fork()) : null;
    const classes = `${this.classes()}\n${hierarchy?.classes ?? ''}`;
    this.fields.push({
      text: '$C.grade',
      type: 'int',
      writable: true,
      stable: false,
    });
    this.fieldsOf('static');
    this.fieldsOf('own');
    for (let i = 2 + random.below(4); i > 0; i--) this.method(isAsync);
    this.canAwait = isAsync;
    const run = this.body([], null, 8 + random.below(10)).replace(
      /\breturn;/g,
      'return $C.LOG;',
    );
    const last = this.fields.map((p) => this.noteOf(p)).join('\n');
    const imports = [
      hasModule &&
        `import { count, LIST, LIMIT, step, peek, fold } from './${id}_m';\nimport * as Mod from './${id}_m';`,
      hasBase && `import { $C_base } from './${id}_b';`,
    ].filter(Boolean);
    const own = [
      ...this.members,
      isAsync ? 'async run()' : 'run(): unknown',
      `{\n${run}\nreturn this.finish();\n}`,
      `finish(): unknown {\n${last}\n${hierarchy?.use ?? ''}\nreturn $C.LOG;\n}`,
    ].join('\n');
    const inner = `${classes}\n${this.used.size > 0 ? TRAP_CLASSES : ''}`;
    const shared = neededIn(`${own}\n${inner}\n${module}`);
    const file = `${imports.join('\n')}
type Shape = { n: int; x: float; size: int; list: int[]; tag?: string };
export class $C extends ${hasBase ? '$C_base' : 'RefCounted'} {
${shared.members.join('\n')}
${own}
}
export namespace $C {
${inner}
${shared.classes.join('\n')}
}
`;
    const files = {
      ...(hasModule && {
        [`${id}_m`]: `import { $C } from './${id}';\n${module}`,
      }),
      ...(hasBase && { [`${id}_b`]: BASE }),
    };
    return {
      id,
      source: { file: rearrange(file, random.fork()), files },
      traps: [...this.used],
    };
  }

  private func(
    text: string,
    params: Type[],
    returns: Type,
    more: Partial<Func> = {},
  ): void {
    this.funcs.push({
      text,
      params,
      returns,
      optional: 0,
      rest: false,
      effects: false,
      async: false,
      cost: 5,
      ...more,
    });
  }

  /** A file with functions and variables. Returns its text. */
  private useModule(): string {
    const inside = (text: string, type: Type, writable = true): Place => ({
      text,
      type,
      writable,
      stable: false,
    });
    const { random } = this;
    this.inModule = true;
    this.fields = [
      inside('hidden', 'int'),
      inside('count', 'int'),
      inside('total', 'int'),
      inside('i', 'int'),
      inside('item', 'string'),
      inside('LIST', 'int[]', false),
      inside('LIMIT', 'int', false),
      inside('state', 'Shape', false),
    ];
    this.func('twist', ['int'], 'int', { effects: true });
    this.func('step', ['int'], 'int', { optional: 1, effects: true });
    this.func('peek', ['int'], 'int');
    this.func('fold', ['int', 'int'], 'int');
    const own: Func[] = [];
    let text = MODULE;
    for (let k = 1 + random.below(3); k > 0; k--) {
      const params = Array.from({ length: random.below(3) }, () => this.type());
      const returns = this.type();
      const name = `mod${k}`;
      const places = this.parameters(params);
      this.usedCost = 0;
      const body = this.body(places, returns, 2 + random.below(6));
      const head = places.map((p) => `${p.text}: ${p.type}`).join(', ');
      text += `export function ${name}(${head}): ${returns} {\n${body}\n}\n`;
      const func: Func = {
        text: name,
        params,
        returns,
        optional: 0,
        rest: false,
        effects: true,
        async: false,
        cost: 5 + this.usedCost,
      };
      own.push({ ...func, text: `Mod.${name}` });
      this.funcs.push(func);
    }
    this.inModule = false;
    this.funcs = own;
    this.fields = [
      inside('count', 'int', false),
      inside('Mod.count', 'int', false),
      inside('LIST', 'int[]', false),
      inside('Mod.LIMIT', 'int', false),
      inside('Mod.state', 'Shape', false),
    ];
    this.func('step', ['int'], 'int', { optional: 1, effects: true });
    this.func('Mod.step', ['int'], 'int', { optional: 1, effects: true });
    this.func('peek', ['int'], 'int');
    this.func('Mod.fold', ['int', 'int'], 'int');
    this.func('fold', ['int', 'int'], 'int');
    this.func('Mod.label', ['string', 'Record<string, int>'], 'string', {
      optional: 1,
    });
    return text;
  }

  private useBase(): void {
    const field = (text: string, type: Type, writable = true) =>
      this.fields.push({ text, type, writable, stable: false });
    field('this.base_n', 'int');
    field('this.base_list', 'int[]');
    field('this.base_double', 'int');
    field('$C_base.shared', 'int');
    this.func('this.base_add', ['int', 'int'], 'int', {
      optional: 1,
      effects: true,
    });
    this.func('this.base_look', ['int'], 'int');
    this.func('this.hook', ['int'], 'string');
    this.members.push(
      this.random.chance(0.5)
        ? `hook(n: int): string { return super.hook(n + 1) + '!'; }`
        : `hook(n: int): string { return 'own' + str(n); }`,
    );
    if (this.random.chance(0.4)) {
      this.members.push(
        `base_look(n: int): int { return super.base_look(n) * 2 - this.base_n; }`,
      );
    }
  }

  private noteOf(place: Place): string {
    const id = ++this.traces;
    const { text, type } = place;
    if (type === 'float') return `$C.LOG.append([${id}, ${text} / 2]);`;
    return `${this.traced(type, text)};`;
  }

  private fieldsOf(kind: 'static' | 'own'): void {
    const { random } = this;
    const taken = new Set<string>();
    for (let i = 3 + random.below(5); i > 0; i--) {
      const type = random.pick(TYPES);
      const name = `${kind === 'static' ? 's_' : ''}${random.pick(FIELD_NAMES)}`;
      // The classes and enums don't exist yet when the static fields start.
      if (taken.has(name) || (kind === 'static' && type.includes('$C')))
        continue;
      taken.add(name);
      const text = `${kind === 'static' ? '$C' : 'this'}.${name}`;
      const value = this.initializer(type, kind === 'static');
      const isPlain = /^(int|float|string|bool|\$C\.E)$/.test(type);
      const form =
        kind === 'own' && random.chance(0.4)
          ? random.below(isPlain ? 3 : 2)
          : -1;
      if (form === 0) {
        this.members.push(
          `_${name}: ${type} = ${value};\nget ${name}(): ${type} { return this._${name}; }\nset ${name}(v: ${type}) { $C.LOG.append('set ${name}'); this._${name} = v; }`,
        );
      } else if (form === 1) {
        this.members.push(
          `_${name}: ${type} = ${value};\nget ${name}(): ${type} { $C.LOG.append('get ${name}'); return this._${name}; }\nset ${name}(${name}: ${type}) { this._${name} = ${name}; }`,
        );
      } else if (form === 2) {
        const start =
          { int: 0, float: 0, string: "''", bool: false }[type as 'int'] ?? 0;
        this.members.push(
          `/*js _own_${name} = ${start};*/\nget ${name}(): ${type} ${this.accessorBody(type, `return this./*own*/${name};`)}\nset ${name}(${name}2: ${type}) ${this.accessorBody(null, `this./*own*/${name} = ${name}2;`)}`,
        );
      } else {
        this.members.push(
          `${kind === 'static' ? 'static ' : ''}${name}: ${type} = ${value};`,
        );
      }
      this.fields.push({
        text,
        type,
        writable: true,
        stable: false,
        traced: form >= 0,
      });
    }
  }

  /** What it reads has its value by then. */
  private initializer(type: Type, isStatic: boolean): string {
    const { random, fields, funcs } = this;
    if (random.chance(0.5)) return this.literal(type);
    if (isStatic) {
      this.fields = fields.filter((p) => !/^this\./.test(p.text));
      // A function of the module may need the class.
      this.funcs = [];
    }
    const mode = random.chance(0.5) ? 'acts' : 'reads';
    const value = this.expression(type, 1, mode);
    Object.assign(this, { fields, funcs });
    const isEarly =
      isStatic && /\$C\.(?!(t|same|small|short)\b|s_)/.test(value);
    return isEarly ? this.literal(type) : value;
  }

  private accessorBody(returns: Type | null, last: string): string {
    this.pure = true;
    this.returns = returns;
    this.scopes.push([]);
    const text = this.block({ depth: 2, loop: false, inSwitch: false });
    this.scopes.pop();
    this.returns = null;
    this.pure = false;
    return `{\n${text}\n${last}\n}`;
  }

  private method(canBeAsync: boolean): void {
    const { random } = this;
    const isStatic = random.chance(0.25);
    // `this` is not there, and neither are the methods on it.
    const pure = random.chance(0.4);
    const isAsync = canBeAsync && !pure && random.chance(0.5);
    const params = Array.from({ length: random.below(4) }, () =>
      random.pick(TYPES),
    );
    const optional = random.chance(0.3) ? random.below(params.length + 1) : 0;
    const returns = random.pick(TYPES);
    const name = `m${++this.names}`;
    const rest = random.chance(0.15);
    const saved = { fields: this.fields, funcs: this.funcs };
    if (isStatic) {
      this.fields = this.fields.filter((p) => !p.text.startsWith('this.'));
      this.funcs = this.funcs.filter((f) => !f.text.startsWith('this.'));
    }
    const places = this.parameters(params);
    this.usedCost = 0;
    this.canAwait = false;
    const head = places.map(({ text, type }, i) => {
      if (i < params.length - optional) return `${text}: ${type}`;
      if (random.chance(0.4)) return `${text}: ${type} = ${this.literal(type)}`;
      // It reads those before it, but knows none after it.
      const hidden = places
        .slice(i)
        .map((p) => ({ ...p, type: 'hidden' as Type }));
      this.scopes.push([...places.slice(0, i), ...hidden]);
      const value = this.closed(type, !pure);
      this.scopes.pop();
      return `${text}: ${type} = ${value}`;
    });
    const all: Place = {
      text: 'rest',
      type: 'rest',
      writable: false,
      stable: false,
    };
    if (rest) head.push('...rest: int[]');
    this.pure = pure;
    this.canAwait = isAsync;
    const wait =
      isAsync && random.chance(0.7)
        ? '$C.LOG.append("wait");\nawait (Engine.get_main_loop() as SceneTree).process_frame;'
        : undefined;
    const code = this.body(
      rest ? [...places, all] : places,
      returns,
      1 + random.below(6),
      wait,
    );
    this.pure = false;
    Object.assign(this, saved);
    this.members.push(
      `${isStatic ? 'static ' : ''}${isAsync ? 'async ' : ''}${name}(${head.join(', ')}): ${isAsync ? `Promise<${returns}>` : returns} {\n${code}\n}`,
    );
    const func: Func = {
      text: `${isStatic ? '$C' : 'this'}.${name}`,
      params,
      optional,
      rest,
      returns,
      effects: !pure,
      async: isAsync,
      cost: 5 + this.usedCost,
    };
    this.funcs.push(func);
  }

  /** Three classes that override each other's methods. */
  private classes(): string {
    const { random } = this;
    const int = (...names: string[]) => {
      const terms = [...names, String(random.below(9))];
      return `(${random.pick(terms)} ${random.pick(['+', '-', '^', '*'])} ${random.pick(terms)}) % 1000`;
    };
    // An override may leave out a parameter, and then its children do as well.
    const without = new Set<string>();
    const override = (name: string, param: string) => {
      if (random.chance(0.4)) return '';
      const isFirst = !without.has(name);
      if (!isFirst || random.chance(0.25)) {
        without.add(name);
        const parent = isFirst ? random.below(9) : '';
        return `${name}(): int { return super.${name}(${parent}) + ${random.pick(['this.n', '1'])} % 1000; }`;
      }
      return `${name}(${param}: int): int { ${random.chance(0.5) ? `$C.LOG.append('${name} ${++this.traces}');` : ''} return ${random.pick(
        [
          `super.${name}(${int(param)}) + ${random.below(5)}`,
          int(param, 'this.n'),
          `super.${name}(${param})`,
        ],
      )}; }`;
    };
    return `export const K: int = 4;
export enum E { P, Q = 4, R }
export class A extends RefCounted {
n: int;
half: float = 3;
_twice: int = 1;
constructor(n: int = ${random.below(9)}) { super(); this.n = ${int('n')}; }
get twice(): int { return this._twice * 2; }
set twice(v: int) { this._twice = v + ${random.below(3)}; }
me(): A { return this; }
static make(n: int): A { return new $C.B(n + 1); }
look(a: int): int { return ${int('a', 'this.n')}; }
hit(a: int): int { this.n = ${int('a', 'this.n')}; return this.n; }
tag(): string { return 'A' + str(this.look(${random.below(5)})); }
}
export class B extends A {
constructor(n: int) { super(${int('n')}); this.half = ${random.below(5)}; }
${override('look', 'a')}
${override('hit', 'b')}
${random.chance(0.5) ? `tag(): string { return 'B' + super.tag(); }` : ''}
}
export class D extends B {
extra: string = 'd';
${override('look', 'b')}
${override('hit', 'a')}
${random.chance(0.5) ? `tag(): string { return this.extra + super.tag(); }` : ''}
}`;
  }
}

const MEMBERS = `${HELPERS}${SNIPPET_MEMBERS}`.trim().split('\n');
const CLASSES = `${SNIPPET_CLASSES}\n${MIXED_CLASSES}`
  .trim()
  .split(/\n(?=export )/);

/** The shared parts that a program uses. Fewer lines make a faster test. */
function neededIn(text: string): { members: string[]; classes: string[] } {
  const parts = [...MEMBERS, ...CLASSES].map((code) => ({
    code,
    // `static set grade(…)`, `static async wait(…)`, `export class Box<T>`
    name: /^(?:static|export)(?: (?:get|set|async|abstract|class))* (\w+)/.exec(
      code,
    )![1]!,
  }));
  const used = new Set<string>();
  const follow = (code: string) => {
    for (const { code: more, name } of parts) {
      if (used.has(more) || !new RegExp(`\\b${name}\\b`).test(code)) continue;
      used.add(more);
      follow(more);
    }
  };
  follow(`${text} LOG`);
  return {
    members: MEMBERS.filter((code) => used.has(code)),
    classes: CLASSES.filter((code) => used.has(code)),
  };
}

/** The same program for the same seed. The traps only add to it. */
export function writeProgram(
  seed: number,
  traps: ReadonlySet<TrapName> = new Set(),
): Program {
  return new ProgramWriter(new Random(seed), traps).write(`fz_${seed}`);
}
