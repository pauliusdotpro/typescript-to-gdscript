/** Another file, with functions and variables that the program shares. */
export const MODULE = `
export type Level = { low: int };
type Shape = { n: int; x: float; size: int; list: int[]; tag?: string };
export enum Rank { LOW, HIGH = 3 }
let hidden: int = 3;
let total: int = 5;
let i: int = 7;
let item: string = 'it';
export let count: int = 0;
export const LIST: int[] = [1, 2];
export const LIMIT: int = Rank.HIGH + 2;
export const state: Shape = { n: 1, x: 2, size: 3, list: LIST };
function twist(n: int): int { hidden = (hidden * 2 + n) % 100; return hidden; }
export function step(by: int = 1): int {
  count += by % 10;
  if (LIST.size() < LIMIT) LIST.append(count);
  state.n = twist(count);
  return state.n;
}
export function peek(n: int): int { const count = n + 1; return count + hidden; }
export const fold = (a: int, b: int): int => (a * 3 - b) % 100;
export function label(name: string, from: Record<string, int> = { a: 1 }): string { return \`\${name}:\${from['a']!}\`; }
`;

/** Another file, with the class that the one of the program extends. */
export const BASE = `
export class $C_base extends RefCounted {
  static shared: int = 5;
  base_n: int = 1;
  base_list: int[] = [7];
  get base_double(): int { return this.base_n * 2; }
  set base_double(v: int) { this.base_n = v % 50; }
  base_add(n: int, times: int = 2): int { for (const _i of range(absi(times) % 4)) this.base_n = (this.base_n + n) % 100; this.base_list = [this.base_n]; return this.base_n; }
  base_look(n: int): int { return this.base_n + n + len(this.hook(n)); }
  hook(n: int): string { return 'base' + str(n); }
}
`;
