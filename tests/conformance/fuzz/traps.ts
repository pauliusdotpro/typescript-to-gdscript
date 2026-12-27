import type { Random } from './random.ts';

/** A silent difference that is known already. */
export interface Trap {
  why: string;
  /** Only in a function that may wait. */
  async?: true;
  /** Statements that run into it and put what they see into the trace. */
  write(random: Random): string;
}

const small = (random: Random) => 1 + random.below(8);
const log = (value: string) => `$C.LOG.append(${value});`;

/** By the name of the option that leaves it out. */
export const TRAPS = {
  floatToInt: {
    why: 'a place typed as `int` drops the fraction',
    write: (r) => `
const f: float = ${small(r)}.5;
const n: int = f as int;
${log('n')}`,
  },
  wideShift: {
    why: 'shifts and bits have 64 bits, not 32',
    write: (r) => `
const n: int = ${31 + r.below(8)};
${log('1 << n')}`,
  },
  wideInt: {
    why: 'an int has 64 bits, so it is exact beyond 2 ** 53 and then wraps',
    write: (r) => `
let n: int = ${small(r)};
for (const _i of range(30)) n = n * 31 + 7;
${log('n')}`,
  },
  numberKeys: {
    why: 'number keys keep the order they were added in',
    write: (r) => `
const d: Dictionary<int, int> = {};
d[${5 + r.below(4)}] = 1;
d[${r.below(4)}] = 2;
${log('d.values()')}`,
  },
  nanIsTrue: {
    why: 'NaN is true in a condition',
    write: () => `
let zero: float = 0.0;
const n: float = zero / zero;
${log("n ? 'true' : 'false'")}`,
  },
  unstableSort: {
    why: '`sort_custom` does not keep the order of equal elements',
    write: () => `
const l: int[][] = [];
for (const i of range(20)) l.append([1, i]);
l.sort_custom((a, b) => a[0]! < b[0]!);
${log('l')}`,
  },
  listText: {
    why: 'an array in text has brackets',
    write: () => `
const l: int[] = [1, 2];
${log('`${l}`')}`,
  },
  negativeIndex: {
    why: 'index -1 is the last element',
    write: (r) => `
const l: int[] = [${small(r)}];
const i: int = -1;
${log('l[i]')}`,
  },
  functionTakesInt: {
    why: 'a function that takes an int drops the fraction of what it is called with',
    write: (r) => `
const f: (x: float) => float = $C.TrBox.twice;
${log(`f(${small(r)}.5)`)}`,
  },
  exponentText: {
    why: '`1e3` is a float in Godot, which shows in text',
    write: (r) => log(`str(${small(r)}e2)`),
  },
  floatDigits: {
    why: 'a float in text has fewer digits',
    write: () => `
const third: float = 1 / 3.0;
${log('str(third)')}`,
  },
  emojiOrder: {
    why: 'strings compare by code point, not by UTF-16 unit',
    write: () => `
const face = '😀';
${log("face < '\\uFFFD'")}`,
  },
  asyncStart: {
    async: true,
    why: 'the caller of a coroutine goes on before what follows its `await`',
    write: () => `
const o = new $C.Tr(1);
o.later();
o.seen.append(0);
await (Engine.get_main_loop() as SceneTree).process_frame;
${log('o.seen')}`,
  },
} satisfies Record<string, Trap>;

export type TrapName = keyof typeof TRAPS;
export const ALL_TRAPS = Object.keys(TRAPS) as TrapName[];

/** The classes the traps need. */
export const TRAP_CLASSES = `
export class Tr extends RefCounted {
n: int;
seen: int[] = [];
constructor(n: int) { /*super*/ this.n = n; }
bump(by: int): int { this.n += by; this.seen.append(by); return this.n; }
async nothing() {}
async later() { await this.nothing(); this.seen.append(1); }
}
export class TrBox<T> extends RefCounted {
held: T;
constructor(held: T) { /*super*/ this.held = held; }
static odd(): int { return 5; }
static twice(x: int): int { return x * 2; }
}`;
