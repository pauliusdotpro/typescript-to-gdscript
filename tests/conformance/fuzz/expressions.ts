import { FORMS, literalOf, type Inner } from './forms.ts';
import type { Random } from './random.ts';
import { VALUE_FORMS } from './value-forms.ts';
import type { Func, Mode, Place, Type } from './types.ts';

/** Writes expressions over what is in scope. */
export abstract class Expressions {
  protected scopes: Place[][] = [[]];
  protected fields: Place[] = [];
  protected funcs: Func[] = [];
  protected localFuncs: Func[][] = [[]];
  protected canAwait = false;
  /** The first scope whose variables the code being written may write to. */
  protected writesFrom = 0;
  /** The first scope of the lambda being written. */
  protected lambdaFrom = 0;
  /** That lambda changes a variable around it. */
  protected changesOuter = false;
  /** How often the code being written runs at most. */
  protected times = 1;
  protected usedCost = 0;
  protected traces = 0;
  protected readonly random: Random;

  constructor(random: Random) {
    this.random = random;
  }

  /** `mayWrite`: also to the variables around it. */
  protected abstract lambda(
    params: readonly Type[],
    returns: Type,
    mayWrite?: boolean,
  ): string;

  /** The value, which also goes into the trace. */
  protected traced(type: Type, value: string): string {
    const id = ++this.traces;
    switch (type) {
      case '$C.A':
      case '$C.A | null':
        return `$C.t_a(${id}, ${value})`;
      case '$C.A[]':
        return `$C.t_l(${id}, ${value})`;
      case '((a: int) => int)':
        return `$C.t_f(${id}, ${value})`;
      case 'int[] | null':
        return `$C.t<int[] | null>(${id}, ${value})`;
      case 'int | null':
        return `$C.t<int | null>(${id}, ${value})`;
      default:
        return `$C.t(${id}, ${value})`;
    }
  }

  protected visible(): Place[] {
    const seen = new Set<string>();
    const found: Place[] = [];
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      for (const place of [...this.scopes[i]!].reverse()) {
        if (seen.has(place.text)) continue;
        seen.add(place.text);
        found.push(place);
      }
    }
    return [...found, ...this.fields.filter((p) => !seen.has(p.text))];
  }

  protected places(type: Type, writable = false): Place[] {
    return this.visible().filter(
      (p) => p.type === type && (!writable || p.writable),
    );
  }

  protected callable(returns: Type | null, mode: Mode): Func[] {
    const names = new Set(this.scopes.flat().map((p) => p.text));
    const locals = this.localFuncs.flat().filter((f) => !names.has(f.text));
    return [...locals, ...this.funcs].filter(
      (f) =>
        (returns === null || f.returns === returns) &&
        (mode === 'acts' || !f.effects) &&
        (!f.async || this.canAwait) &&
        f.cost * this.times < 400,
    );
  }

  protected call(func: Func, depth: number, mode: Mode): string {
    this.usedCost += func.cost * this.times;
    const { params, optional } = func;
    const given =
      params.length - (optional > 0 ? this.random.below(optional + 1) : 0);
    const args = params
      .slice(0, given)
      .map((type) => this.expression(type, depth + 1, mode));
    if (func.rest && given === params.length) {
      for (let i = this.random.below(3); i > 0; i--) {
        args.push(this.expression('int', depth + 1, mode));
      }
    }
    const text = `${func.text}(${args.join(', ')})`;
    return func.async ? `(await ${text})` : text;
  }

  /** A whole expression, as in the right side of an assignment. */
  protected whole(type: Type): string {
    if (this.random.chance(0.6)) {
      const funcs = this.callable(type, 'acts').filter((f) => f.effects);
      if (funcs.length > 0 && this.random.chance(0.6)) {
        return this.call(this.random.pick(funcs), 1, 'acts');
      }
      return this.expression(type, 0, 'acts');
    }
    return this.expression(type, 0, 'reads');
  }

  /**
   * A value for a place that takes no statements. It may run what changes a
   * field, but changes no local itself: the converter refuses that.
   */
  protected closed(type: Type, canAct: boolean): string {
    const funcs = this.callable(type, 'acts').filter((f) => f.effects);
    return canAct && funcs.length > 0 && this.random.chance(0.5)
      ? this.call(this.random.pick(funcs), 2, 'reads')
      : this.expression(type, 1, 'reads');
  }

  protected expression(type: Type, depth: number, mode: Mode): string {
    const { random } = this;
    const again = (of: Type) => this.expression(of, depth + 1, mode);
    const places = this.places(type);
    if (
      places.length > 0 &&
      random.chance(depth === 0 ? 0.1 : depth > 2 ? 0.8 : 0.3)
    ) {
      return random.pick(places).text;
    }
    if (depth > 3) return this.literal(type);
    const funcs = this.callable(type, mode);
    if (funcs.length > 0 && random.chance(0.25)) {
      return this.call(random.pick(funcs), depth, mode);
    }
    if (depth < 3 && random.chance(0.12)) return this.traced(type, again(type));
    if (depth < 3 && random.chance(0.08)) {
      return `(${again('bool')} ? ${again(type)} : ${again(type)})`;
    }
    if (depth < 2 && random.chance(0.04) && this.times < 40) {
      const given = random.pick<Type>(['int', 'string', '$C.A']);
      const called = this.lambda([given], type, mode === 'acts');
      return `(${called})(${again(given)})`;
    }
    if (type === '((a: int) => int)' && random.chance(0.6)) {
      return this.lambda(['int'], 'int');
    }
    const forms = [...FORMS[type], ...(VALUE_FORMS[type] ?? [])];
    const inner: Inner = {
      random,
      of: again,
      still: (of) => {
        const { canAwait } = this;
        this.canAwait = false;
        const text = again(of);
        this.canAwait = canAwait;
        return text;
      },
      on: (of, write) => {
        const found = this.places(of);
        return found.length > 0 ? write(random.pick(found).text) : null;
      },
      to: (of, write) => {
        if (mode === 'reads') return null;
        const found = this.places(of, true);
        return found.length > 0 ? write(random.pick(found).text) : null;
      },
      at: (of, write) => {
        if (mode === 'reads') return null;
        const found = this.places(of);
        return found.length > 0 ? write(random.pick(found).text) : null;
      },
      traced: (of) => this.traced(of, again(of)),
      literal: (of) => this.literal(of),
      walked: (list) => (mode === 'acts' ? `${list}.duplicate()` : list),
    };
    for (let tries = 4; tries > 0 && forms.length > 0; tries--) {
      const text = random.pick(forms)(inner);
      if (text !== null) return text;
    }
    return this.literal(type);
  }

  protected literal(type: Type): string {
    return literalOf(type, this.random);
  }
}
