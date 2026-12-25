export namespace MyClass {
  export class Item extends RefCounted {
    tags: string[] = [];
  }
}

export class MyClass extends Node2D {
  // `range()` and `map()` make arrays without a runtime type
  ids: int[] = range(3);
  children: Node[] = this.get_children().filter((c) => c.is_inside_tree());
  maybe: int[] | null = range(3);
  untyped = range(3);
  watched: int[] = gd.getset({
    value: range(2),
    get: null,
    set: (v: int[]) => {
      this.watched = v;
    },
  });

  doubled(values: int[], extra: float[] = []): int[] {
    const local: int[] = values.map((v) => v * 2);
    const copy: int[] = values.slice(1);
    const small: int[] = values.filter((v) => v < 2).slice(0);
    const literal: int[] = [3, 1].filter((v) => v > 1);
    const picked: int[] = values.is_empty() ? [1] : values;
    const both: int[] = gd.ops.add(values, copy);
    const mixed: int[] = gd.ops.add(values, [1]);
    const shared: int[] = values;
    let later: int[] = [];
    later = range(1, 3);
    this.ids = range(5);
    print(local, small, literal, picked, both, mixed, shared, later, extra);
    return range(2);
  }

  types(stats: Dictionary<string, int>, mode: Key) {
    const names: string[] = stats.keys();
    const vectors: Vector2[] = names.map((n) => Vector2(n.length(), 0));
    const packed: PackedInt32Array[] = names.map((_n) => PackedInt32Array([1]));
    const rows: int[][] = names.map((_n) => [1]);
    const keys: Key[] = [mode].duplicate();
    const eases: Tween.EaseType[] = [Tween.EASE_IN].duplicate();
    const own: MyClass[] = [this].map((n) => n);
    const items: MyClass.Item[] = names.map((_n) => new MyClass.Item());
    const bytes: int[] = Array(PackedByteArray([1, 2])) as any;
    print(vectors, packed, rows, keys, eases, own, items, bytes);
  }

  uses() {
    const pick = (values: int[]) => values.size();
    pick([1, 2]);
    this.doubled(range(3), [1].map((v) => v * 0.5));
    // GDScript does not know the type of `item`
    const item = new MyClass.Item();
    item.tags = ["a"];
    const typed: MyClass.Item = new MyClass.Item();
    typed.tags = ["a"];
    // No written type: left as it is
    const free = range(3);
    for (const i of range(3)) print(i, free);
  }
}
