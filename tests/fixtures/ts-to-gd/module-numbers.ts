import { is_even } from './module-combat';

export const START = 10;
// GDScript's own constants are constants, too.
export const FULL_TURN = PI * 2;

export function is_odd(n: int): bool {
  return n === 0 ? false : is_even(n - 1);
}
