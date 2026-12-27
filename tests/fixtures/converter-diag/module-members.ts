export const list: int[] = [];

// The module's own call would run Godot's `clampi`.
export function clampi(a: int, b: int, c: int): int {
  return a > b ? clampi(b, a, c) : a;
}
// `preload(...).duplicate()` copies the script.
export function duplicate(): void {}
export const source_code = 'mine';

class Helper extends RefCounted {}
print('on load');
