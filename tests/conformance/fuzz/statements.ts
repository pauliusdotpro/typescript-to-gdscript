import { NAMES, SimpleStatements } from './simple.ts';
import type { Random } from './random.ts';
import { MIXED_ASYNC_SNIPPETS, MIXED_SNIPPETS } from './mixed-snippets.ts';
import {
  ASYNC_SNIPPETS,
  SNIPPETS,
  type Around as SnippetWriter,
} from './snippets.ts';
import { ALL_TRAPS, TRAPS, type Trap, type TrapName } from './traps.ts';
import type { Func, Place, Type } from './types.ts';

/** Where the code being written stands. */
interface Around {
  depth: number;
  /** `break` and `continue` have a loop to go to. */
  loop: boolean;
  /** `break` leaves a `switch`. */
  inSwitch: boolean;
}

/** Writes functions and blocks, which leave a trace of what they do. */
export abstract class Statements extends SimpleStatements {
  /** What `return` gives in the function being written. */
  protected returns: Type | null = null;
  private budget = 0;
  readonly used = new Set<TrapName>();
  private readonly traps: ReadonlySet<TrapName>;

  constructor(random: Random, traps: ReadonlySet<TrapName>) {
    super(random);
    this.traps = traps;
  }

  /** Code of a function: the parameters, then the statements. */
  protected body(
    params: readonly Place[],
    returns: Type | null,
    size: number,
    start?: string,
  ): string {
    const saved = {
      budget: this.budget,
      returns: this.returns,
    };
    this.budget = size;
    this.returns = returns;
    this.scopes.push([...params]);
    this.localFuncs.push([]);
    const lines = start === undefined ? [] : [start];
    this.written.push(lines);
    const around = { depth: 0, loop: false, inSwitch: false };
    while (this.budget > 0) lines.push(this.statement(around));
    if (returns !== null) lines.push(`return ${this.value(returns)};`);
    this.scopes.pop();
    this.localFuncs.pop();
    this.written.pop();
    Object.assign(this, saved);
    return lines.filter(Boolean).join('\n');
  }

  protected lambda(
    params: readonly Type[],
    returns: Type,
    mayWrite = false,
  ): string {
    const saved = {
      writesFrom: this.writesFrom,
      lambdaFrom: this.lambdaFrom,
      canAwait: this.canAwait,
      pure: this.pure,
    };
    this.lambdaFrom = this.scopes.length;
    if (!mayWrite) this.writesFrom = this.scopes.length;
    this.canAwait = false;
    const places = this.parameters(params);
    const named = `(${places.map((p) => `${p.text}: ${p.type}`).join(', ')}): ${returns}`;
    const head = `${named} =>`;
    let text: string;
    if (this.random.chance(mayWrite ? 0.3 : 0.6) || this.times > 20) {
      this.scopes.push(places);
      this.localFuncs.push([]);
      const value = this.expression(returns, 2, 'reads');
      text = `${head} ${value.startsWith('{') ? `(${value})` : value}`;
      this.scopes.pop();
      this.localFuncs.pop();
    } else {
      this.pure = true;
      const code = `{\n${this.body(places, returns, 1 + this.random.below(2))}\n}`;
      // Without a `this` of its own, a `function` means the same.
      const isFunction = !/\bthis\b/.test(code) && this.random.chance(0.3);
      text = isFunction ? `function ${named} ${code}` : `${head} ${code}`;
    }
    Object.assign(this, saved);
    return text;
  }

  protected block(
    around: Around,
    inner: readonly Place[] = [],
    first = '',
  ): string {
    this.scopes.push([...inner]);
    this.localFuncs.push([]);
    const lines = first === '' ? [] : [first];
    this.written.push(lines);
    for (let i = 1 + this.random.below(3); i > 0; i--) {
      lines.push(this.statement({ ...around, depth: around.depth + 1 }));
    }
    this.scopes.pop();
    this.localFuncs.pop();
    this.written.pop();
    return `{\n${lines.filter(Boolean).join('\n')}\n}`;
  }

  private statement(around: Around): string {
    const { random } = this;
    this.budget--;
    this.usedCost += this.times;
    const trap = this.trap();
    const deep = around.depth > 3 || this.budget <= 0;
    const simple = [
      () => this.declare(),
      () => this.declare(),
      () => this.assign(),
      () => this.assign(),
      () => this.note(),
      () => this.note(),
      () => this.change(),
      () => this.change(),
      () => this.callOnly(),
      () => this.jump(around),
    ];
    const nested = [
      () => this.choose(around),
      () => this.choose(around),
      () => this.loop(around),
      () => this.loop(around),
      () => this.loop(around),
      () => this.switch(around),
      () => this.switch(around),
      () => this.localFunction(),
      () => this.block(around),
      () => this.snippet(around),
      () => this.snippet(around),
    ];
    return trap + random.pick(deep ? simple : [...simple, ...nested])();
  }

  /** A known bug, if it is switched on. The program is the same without it. */
  private trap(): string {
    const random = this.random.fork();
    if (!random.chance(0.06)) return '';
    const name = random.pick(ALL_TRAPS);
    const trap: Trap = TRAPS[name];
    if (trap.async && !this.canAwait) return '';
    if (this.inModule || !this.traps.has(name)) return '';
    this.used.add(name);
    return `{\n${trap.write(random).trim()}\n}\n`;
  }

  private snippet(around: Around): string {
    if (this.pure || this.times > 20) return this.note();
    const { random } = this;
    const from =
      this.canAwait && random.chance(0.5)
        ? [...ASYNC_SNIPPETS, ...MIXED_ASYNC_SNIPPETS]
        : [...SNIPPETS, ...MIXED_SNIPPETS];
    const saved = this.times;
    this.times *= 4;
    const writer: SnippetWriter = {
      ...this.inner(),
      note: (value) => `$C.LOG.append([${++this.traces}, ${value}]);`,
      block: (...locals) =>
        this.block(
          { ...around, loop: false, inSwitch: false },
          locals.map((text) => ({
            text,
            type: 'int',
            writable: false,
            stable: true,
          })),
        ),
    };
    this.scopes.push([]);
    const text = random.pick(from)(writer);
    this.scopes.pop();
    this.times = saved;
    this.usedCost += 30 * saved;
    return `{\n${text}\n}`;
  }

  private jump(around: Around): string {
    const { random } = this;
    const jumps: string[] = [];
    if (around.loop) jumps.push('continue;');
    // One deep in a `case` that has more behind it is refused, with a reason.
    if (around.inSwitch ? random.chance(0.07) : around.loop)
      jumps.push('break;');
    if (around.depth > 0) {
      jumps.push(
        this.returns === null
          ? 'return;'
          : `return ${this.value(this.returns)};`,
      );
    }
    if (jumps.length === 0) return this.note();
    const jump = random.pick(jumps);
    return `if (${this.condition()}) ${random.chance(0.5) ? jump : `{\n${this.note()}\n${jump}\n}`}`;
  }

  private choose(around: Around): string {
    const { random } = this;
    let text = `if (${this.condition()}) ${this.block(around)}`;
    while (random.chance(0.3))
      text += ` else if (${this.condition()}) ${this.block(around)}`;
    if (random.chance(0.5)) text += ` else ${this.block(around)}`;
    return text;
  }

  private loop(around: Around): string {
    const { random } = this;
    if (this.times > 30) return this.choose(around);
    const saved = this.times;
    const inside = { ...around, loop: true, inSwitch: false };
    const count = 1 + random.below(4);
    const counter = `c${++this.uid}`;
    const step = (writable = false): Place => ({
      text: counter,
      type: 'int',
      writable,
      stable: false,
    });
    const limited = (times: number) => (this.times = saved * times);
    const text = random.pick([
      () => {
        limited(count);
        const name = random.chance(0.5) ? counter : random.pick(NAMES);
        const head = random.pick([
          `let ${name}: int = 0; ${name} < ${count}; ${name}++`,
          `let ${name}: int = ${count}; ${name} > 0; ${name} -= 1`,
          `let ${name}: int = 0; ${name} < ${count * 2}; ${name} += 2`,
          `let ${name}: int = 0, end${counter}: int = ${count}; ${name} < end${counter}; ++${name}`,
        ]);
        const skip = random.chance(0.2)
          ? `if (${name} === 1) ${name} += ${head.includes('> 0') ? -1 : 1};`
          : '';
        const place = { ...step(), text: name };
        return `for (${head}) ${this.block(inside, [place], skip)}`;
      },
      () => {
        limited(count);
        const each = { ...this.newPlace('int', 'const'), text: counter };
        const over = random.pick([
          `range(${count})`,
          `range(${count}, 0, -1)`,
          `[${Array.from({ length: count }, () => this.expression('int', 1, 'reads')).join(', ')}]`,
        ]);
        return `for (const ${each.text} of ${over}) ${this.block(inside, [each])}`;
      },
      () => {
        limited(8);
        const source = random.pick<Type>([
          'int[]',
          'string[]',
          'Record<string, int>',
        ]);
        const places = this.places(source);
        if (places.length === 0) return this.note();
        const from = random.pick(places).text;
        const name = random.pick(NAMES);
        const each: Place = {
          text: from.includes(name) || random.chance(0.5) ? counter : name,
          type: source === 'int[]' ? 'int' : 'string',
          writable: false,
          stable: true,
        };
        const list =
          source === 'Record<string, int>'
            ? `${from}.keys()`
            : `${from}.duplicate()`;
        return `for (const ${each.text} of ${list}) ${this.block(inside, [each])}`;
      },
      () => {
        limited(count);
        const test = random.chance(0.4)
          ? ` && ${this.expression('bool', 1, this.mode())}`
          : '';
        return `let ${counter}: int = 0;\nwhile (${counter} < ${count}${test}) ${this.block(inside, [step()], `${counter}++;`)}`;
      },
      () => {
        limited(count);
        const place = this.random.chance(0.5) ? this.target('int') : null;
        const more = place
          ? `(${place.text} = ${counter} + ${this.expression('int', 2, this.mode())}) != 0 `
          : `${this.expression('bool', 1, this.mode())} `;
        return random.pick([
          () =>
            `let ${counter}: int = ${count + 1};\nwhile (--${counter} > 0 && ${more}) ${this.block(inside, [step()])}`,
          () =>
            `for (let ${counter}: int = 0; (${counter} += 1) <= ${count} && ${more}; ) ${this.block(inside, [step()])}`,
          () =>
            `for (let ${counter}: int = 0; ${counter}++ < ${count}; $C.same<int>(${this.expression('int', 1, this.mode())})) ${this.block(inside, [step()])}`,
        ])();
      },
      () => {
        limited(count);
        return `let ${counter}: int = ${count};\nwhile (true) ${this.block(inside, [step()], `${counter} -= 1;\nif (${counter} < 0) break;`)}`;
      },
    ])();
    this.times = saved;
    return text;
  }

  private switch(around: Around): string {
    const { random } = this;
    const type = random.pick<Type>(['int', 'string', '$C.E']);
    const labels = {
      int: ['0', '1', '2', '3', '-1', '$C.K'],
      string: [`'a'`, `'bc'`, `''`, `'0'`],
      '$C.E': ['$C.E.P', '$C.E.Q', '$C.E.R'],
    }[type as 'int'].filter(() => random.chance(0.6));
    if (labels.length === 0) return this.note();
    const subject = this.value(type);
    const inside = { ...around, inSwitch: true };
    const parts = labels.map((constant, i) => {
      const label = random.chance(0.15)
        ? `(${this.closed(type, !this.pure)}) as ${type}`
        : constant;
      return i < labels.length - 1 && random.chance(0.2)
        ? `case ${label}:`
        : `case ${label}: ${this.block(inside).replace(/\n}$/, '\nbreak;\n}')}`;
    });
    if (random.chance(0.6)) {
      const last = `default: ${this.block(inside).replace(/\n}$/, '\nbreak;\n}')}`;
      if (random.chance(0.3)) parts.unshift(last);
      else parts.push(last);
    }
    return `switch ((${subject}) as ${type}) {\n${parts.join('\n')}\n}`;
  }

  /** A lambda in a variable, for the statements after it. */
  private localFunction(): string {
    const { random } = this;
    const params = Array.from({ length: random.below(3) }, () =>
      random.pick<Type>(['int', 'string', 'float', 'int[]']),
    );
    const returns = random.pick<Type>([
      'int',
      'string',
      'bool',
      'int[]',
      '$C.A',
    ]);
    const text = `fn${++this.uid}`;
    const func: Func = {
      text,
      params,
      optional: 0,
      rest: false,
      returns,
      effects: false,
      async: false,
      cost: 5,
    };
    const { times, usedCost } = this;
    this.times = 1;
    this.usedCost = 0;
    const { changesOuter } = this;
    this.changesOuter = false;
    const code = this.lambda(params, returns, true);
    func.effects = this.changesOuter;
    this.changesOuter = changesOuter;
    func.cost += this.usedCost;
    this.times = times;
    this.usedCost = usedCost;
    this.localFuncs.at(-1)!.push(func);
    return `const ${text} = ${code};`;
  }
}
