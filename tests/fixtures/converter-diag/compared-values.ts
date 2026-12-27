// @godot-typings
export class ComparedValues extends Node {
  same(a: int[], b: int[] | null, c: { n: int }, d: Dictionary, e: any) {
    print(a === b, c !== d, PackedInt32Array(a) === PackedInt32Array(b!));
    print(a === e, a < b!);
    print(is_same(a, b), gd.ops.eq(a, b), gd.ops.ne(c, { n: 1 }), gd.ops.eq(d, d));
    print(a === null, e === 1, this === e, a[0] === b![0]);
  }

  inherited(d: Record<string, int>, own: { toString: int }) {
    print('constructor' in d, 'toString' in own, d.has('constructor'));
    print({ __proto__: d }, { toString: () => 'mine' });
  }

  toString(): string {
    const own = () => 'mine';
    return `${own}`;
  }
}
