import type { ModuleUser } from './module-user';
import { is_odd, START } from './module-numbers';

/** Hits before a knockout. */
export const MAX_HITS = 3;
export const REACH: float = MAX_HITS * 1.5 + START;
const HOME = Vector2(1, 2);
// A GDScript `const` array is read-only, so this is a variable.
export const history: string[] = [];
export let rounds = 0;
export let leader: ModuleUser | null = null;

/** How to stand. */
export enum Stance {
  HIGH,
  LOW,
}

export type Name = string;
export interface Hit {
  by: string;
}

/** Whether it is even. The two modules import each other. */
export function is_even(n: int): bool {
  return n === 0 ? true : is_odd(n - 1);
}

export const twice = (n: int): int => n * 2;

export function next_round(): int {
  rounds += 1;
  history.push_back(str(rounds));
  return rounds;
}

/** Heal by an amount, or by the name of a potion. */
export function heal(by: int): int;
export function heal(by: string): int;
export function heal(by: unknown): int {
  return helper(int(str(by).length()));
} // not less than MAX_HITS

function helper(n: int): int {
  return twice(n) + MAX_HITS;
}

export async function pause(node: Node): Promise<int> {
  await node.get_tree().process_frame;
  return 5;
}

export function describe(user: ModuleUser): string {
  return user.title() + str(HOME);
}
