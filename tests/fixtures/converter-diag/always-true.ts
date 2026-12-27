// @godot-typings
// What is never `null` and false in Godot when it is empty or zero.
export class AlwaysTrue extends Node {
  list: int[] = [];
  packed: PackedVector2Array = PackedVector2Array();
  stats: Dictionary<string, int> = {};
  offset: Vector2 = Vector2.ZERO;
  wave: { size: int } = { size: 1 };
  hit: Vector2 | string = '';

  conditions(n: int): int {
    if (this.list) return 1;
    while (this.packed) n += 1;
    let zero = !this.offset;
    let pick = this.wave ? 1 : 2;
    let both = n > 0 && this.offset ? 1 : 2;
    let or = this.stats || null;
    if (this.hit) return 2;
    print(zero, pick, both, or);
    for (; this.stats; ) n += 1;
    return 0;
  }

  // `null` is what these ask for.
  fine(at: Vector2 | null, names?: string[]): int {
    let found = this.stats['a'];
    if (at) return 1;
    if (!names) return 2;
    if (found) return 3;
    let first = this.list[0];
    let nested: Dictionary<string, Vector2> = {};
    let place = nested['home'];
    if (place || first) return 4;
    let node: Node = this;
    let cb: Callable = this.fine;
    return node && this.name && cb ? 5 : 6;
  }
}
