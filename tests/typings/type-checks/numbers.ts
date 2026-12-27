/** `int` and `float` take any number, and stay what they are on the way. */
type Kind<T> = typeof __int extends keyof T
  ? 'int'
  : typeof __float extends keyof T
    ? 'float'
    : 'number';
declare function kind<T>(value: T): Kind<NonNullable<T>>;

type Hero = { hp: int; speed: float; list: float[]; left: int | null };
enum Mode {
  A,
  B,
}

export class Numbers extends Node {
  mixes(i: int, f: float, n: number, mode: Mode): void {
    i = f;
    f = i;
    i = n;
    n = i;
    i = mode;
    mode = i;
    i = i + 1;
    i++;
    i += f;
    i = -i | 1;
    const compared = i === f && i !== 3 && i < f && mode === i;
    switch (i) {
      case 1:
      case Mode.B:
    }
    const list: int[] = [1, f, 2.5];
    const text: string = `${i}`;
    print(compared, list[i], text);
    // @ts-expect-error no text
    i = 'x';
    // @ts-expect-error no number
    const bad: string = i;
    print(bad);
  }

  keeps(
    hero: Hero,
    pick: Pick<Hero, 'hp'>,
    omit: Omit<Hero, 'hp'>,
    dictionary: Dictionary<string, int>,
    loose: unknown,
  ): void {
    const a: 'int' = kind(pick.hp);
    const b: 'float' = kind(omit.speed);
    const c: 'float' = kind(hero.list[0]);
    const d: 'int' = kind(hero.left);
    const e: 'int' = kind(dictionary.get('a'));
    const g: 'int' = kind(gd.as(loose, int));
    const h: 'float' = kind(gd.as(loose, float));
    if (gd.is(loose, int)) {
      const inside: 'int' = kind(loose);
      print(inside);
    }
    for (const i of range(3)) {
      const each: 'int' = kind(i);
      print(each);
    }
    print(a, b, c, d, e, g, h);
  }

  keys(i: int, k: 'a' | 'b'): void {
    const names: Record<int, string> = { 1: 'a', 2: 'b' };
    const by: Dictionary<float, int> = { 0.5: 1, 1: 2 };
    const both: Record<string | int, int> = { a: 1, 2: 2 };
    const some: Record<'a' | 'b', int> = { a: 1, b: 2 };
    const modes: Record<Mode, string> = { [Mode.A]: '', [Mode.B]: '' };
    print(names[i], names[1], by[1], both['a'], some[k], modes[Mode.A]);
    // @ts-expect-error a wrong value
    const bad: Record<int, string> = { 1: 1 };
    // @ts-expect-error an unknown name
    const unknown_name: Record<'a', int> = { a: 1, c: 2 };
    print(bad, unknown_name);
  }

  // Godot gives a `Vector2` for a float and a `Vector2i` for an int.
  operators(cell: Vector2i, i: int, f: float, n: number): void {
    const a: Vector2i = gd.ops.mul(cell, i);
    const b: Vector2 = gd.ops.mul(cell, f);
    const c: Vector2i = gd.ops.mul(cell, n);
    const d = gd.ops.mul(cell, f).angle();
    const e: number = gd.ops.div(i, 2);
    // @ts-expect-error a float makes it a `Vector2`
    const bad: Vector2i = gd.ops.mul(cell, f);
    print(a, b, c, d, e, bad);
  }
}
