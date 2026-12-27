import { CHANGES, type Changing } from './changes.ts';
import { Expressions } from './expressions.ts';
import { TYPES, type Mode, type Place, type Type } from './types.ts';

/** Names of locals: ordinary ones, and ones that mean something in Godot. */
export const NAMES = [
  'a',
  'b',
  'n',
  'x',
  'i',
  'total',
  'count',
  'item',
  'matches',
  'when',
  'node',
  'name',
  'size',
  'owner',
  'get',
  'set',
  'load',
  'PI',
  'Node',
  'OS',
  'INF',
  'print',
  'position',
  'value',
  'trace',
  'abs',
  'min',
  'type',
  'run',
  'temp',
  '_x',
  'keys',
];

/** Where the code being written stands. */

/** Writes the statements that have no others in them. */
export abstract class SimpleStatements extends Expressions {
  /** Makes names that nothing else has. */
  protected uid = 0;
  /** The statements so far, of each block around the one being written. */
  protected readonly written: string[][] = [];
  /** What the known bugs need is in the main file. */
  protected inModule = false;

  /** Only the trace may change, as the caller reads other things. */
  protected pure = false;

  /** They may have the names of locals around them. */
  protected parameters(types: readonly Type[]): Place[] {
    const taken = new Set<string>();
    return types.map((type) => {
      let text = this.random.pick(NAMES);
      if (taken.has(text)) text += ++this.uid;
      taken.add(text);
      return { text, type, writable: true, stable: false };
    });
  }

  /**
   * A local. Its name may be one of an outer block, if this block hasn't used
   * that one yet.
   */
  protected newPlace(type: Type, kind: 'let' | 'const'): Place {
    const here = new Set(this.scopes.at(-1)!.map((p) => p.text));
    for (const f of this.localFuncs.at(-1)!) here.add(f.text);
    let text = this.random.pick(NAMES);
    const name = new RegExp(`\\b${text}\\b`);
    const isUsed = this.written.at(-1)?.some((line) => name.test(line));
    if (isUsed || here.has(text)) text += ++this.uid;
    return { text, type, writable: kind === 'let', stable: kind === 'const' };
  }

  protected mode(): Mode {
    return this.pure || this.random.chance(0.4) ? 'reads' : 'acts';
  }

  protected value(type: Type): string {
    const text = this.pure
      ? this.expression(type, 0, 'reads')
      : this.whole(type);
    // Else a loop could double it again and again.
    return type === 'string' ? `$C.short(${text})` : text;
  }

  /** A file that doesn't declare a class can't type an array of it. */
  protected type(): Type {
    const type = this.random.pick(TYPES);
    return this.inModule && type === '$C.A[]' ? 'int[]' : type;
  }

  protected declare(): string {
    const type = this.type();
    const kind = this.random.chance(0.5) ? 'let' : 'const';
    const place = this.newPlace(type, kind);
    // In its own initializer, the name already means the new one.
    const hidden = { ...place, type: 'hidden' as Type };
    this.scopes.at(-1)!.push(hidden);
    const value = this.value(type);
    this.scopes.at(-1)!.pop();
    this.scopes.at(-1)!.push(place);
    // Only where the value says the whole type.
    const isPlain = /^(string|bool|\$C\.A|\$C\.E)$/.test(type);
    if (isPlain && this.random.chance(0.4)) {
      const same = type === 'string' ? value : `${value} as ${type}`;
      return `${kind} ${place.text} = ${same};`;
    }
    if (this.random.chance(0.15)) {
      const { text } = place;
      const test = this.pure ? '$C.K > 3' : this.condition();
      if (!new RegExp(`\\b${text}\\b`).test(test)) {
        place.stable = false;
        return `let ${text}: ${type};\nif (${test}) ${text} = ${value};\nelse {\n${text} = ${this.literal(type)};\n}`;
      }
    }
    return `${kind} ${place.text}: ${type} = ${value};`;
  }

  protected target(type: Type): Place | null {
    const places = this.places(type, true).filter(
      (p) => !this.pure || !/^this\.|^\$C\./.test(p.text),
    );
    const outer = new Set(this.scopes.slice(0, this.writesFrom).flat());
    const own = places.filter((p) => !outer.has(p));
    if (own.length === 0) return null;
    const place = this.random.pick(own);
    this.noteWrite(place);
    return place;
  }

  protected assign(): string {
    const type = this.random.pick(TYPES);
    const to = this.target(type);
    if (to === null) return this.note();
    if (type === 'int') {
      const { random } = this;
      const place = to.text;
      if (to.traced)
        return `${place} ${random.pick(['+=', '^='])} ${random.below(9)};`;
      return random.pick([
        () => `${place} = ${this.value('int')} % 1000;`,
        () =>
          `${place} += ${this.expression('int', 1, this.mode())};\n${place} %= 1000;`,
        () =>
          `${place} -= ${this.expression('int', 1, this.mode())};\n${place} %= 1000;`,
        () => `${place}${random.pick(['++', '--'])};`,
        () => `${random.pick(['++', '--'])}${place};`,
        () =>
          `${place} ${random.pick(['&=', '|=', '^='])} ${this.expression('int', 1, this.mode())};`,
        () => `${place} *= ${random.below(3)};`,
        () =>
          `${place} = +(${place} & 63);\n${place} ${random.pick(['<<=', '>>='])} ${random.below(4)};`,
        () => `${place} %= 9;\n${place} **= 2;`,
      ])();
    }
    if (type === 'float') {
      return `${to.text} = $C.small(${this.value('float')});`;
    }
    if (type === 'string' && !to.traced && this.random.chance(0.4)) {
      return `if (len(${to.text}) < 20) ${to.text} += ${this.expression('string', 1, this.mode())};`;
    }
    return `${to.text} = ${this.value(type)};`;
  }

  protected note(): string {
    const { random } = this;
    const type = this.type();
    const places = this.places(type);
    if (places.length === 0 || random.chance(0.3)) {
      return `${this.traced(type, this.value(type))};`;
    }
    const { text } = random.pick(places);
    const id = ++this.traces;
    switch (type) {
      case 'float':
        return `$C.LOG.append([${id}, ${text} / 2]);`;
      case 'int[]':
      case 'string[]':
        return `$C.LOG.append([${id}, ${text}.duplicate()]);`;
      case 'float[]':
        return `$C.LOG.append([${id}, ${text}[0]! / 2]);`;
      case 'Record<string, int>':
        return `$C.LOG.append([${id}, ${text}.keys(), ${text}.values()]);`;
      case 'Shape':
        return `$C.LOG.append([${id}, ${text}.n, ${text}.x / 2, ${text}.size, ${text}.list.duplicate()]);`;
      case 'Dictionary<int, string>':
        return `for (const k of ${text}.keys()) $C.LOG.append([${id}, int(k), ${text}[k]!]);`;
      case '[int, string]':
        return `$C.LOG.append([${id}, ${text}[0], ${text}[1]]);`;
      default:
        return `${this.traced(type, text)};`;
    }
  }

  protected inner(): Changing {
    // A list may be looked at first, so nothing else may change it.
    const reads = (type: Type) => this.expression(type, 1, 'reads');
    return {
      random: this.random,
      of: reads,
      still: reads,
      act: (type) => this.expression(type, 1, 'acts'),
      to: () => null,
      at: () => null,
      traced: (type) => this.traced(type, reads(type)),
      on: (type, write) => {
        const places = this.places(type);
        return places.length > 0 ? write(this.random.pick(places).text) : null;
      },
      literal: (type) => this.literal(type),
      walked: (list) => list,
    };
  }

  /** Changes what a place holds, which others may hold, too. */
  protected change(): string {
    if (this.pure) return this.note();
    const type = this.random.pick(TYPES);
    const places = this.places(type);
    const changes = CHANGES[type];
    if (places.length === 0 || !changes) return this.note();
    return this.random.pick(changes)(
      this.inner(),
      this.random.pick(places).text,
    );
  }

  /** A lambda that writes to a variable around it, or calls one that does. */
  private noteWrite(place: Place): void {
    if (this.scopes.slice(0, this.lambdaFrom).flat().includes(place)) {
      this.changesOuter = true;
    }
  }

  protected callOnly(): string {
    if (this.pure && this.writesFrom < this.lambdaFrom) {
      const names = new Set(this.scopes.flat().map((p) => p.text));
      const changing = this.localFuncs
        .flat()
        .filter(
          (f) => f.effects && !names.has(f.text) && f.cost * this.times < 400,
        );
      if (changing.length > 0) {
        this.changesOuter = true;
        return `${this.call(this.random.pick(changing), 1, 'reads')};`;
      }
    }
    const funcs = this.callable(null, this.pure ? 'reads' : 'acts');
    if (funcs.length === 0) return this.note();
    const text = this.call(
      this.random.pick(funcs),
      1,
      this.pure ? 'reads' : 'acts',
    );
    if (this.random.chance(0.15) && !text.startsWith('(await')) {
      // An expression whose value nobody takes.
      const test = this.expression('bool', 1, this.mode());
      return this.random
        .pick([
          `${test} && ${text};`,
          `${test} || ${text};`,
          `${test} ? ${text} : $C.next();`,
        ])
        .replace(/^\(/, ';(');
    }
    return `${text.replace(/^\((await .*)\)$/s, '$1')};`;
  }

  protected condition(): string {
    return this.value('bool');
  }
}
