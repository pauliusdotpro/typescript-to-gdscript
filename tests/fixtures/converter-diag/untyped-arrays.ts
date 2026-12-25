// @godot-typings
export class UntypedArrays extends Node {
  typed: int[] = [];
  plain = [1, 2];
  mixed = [1, 2];
  loose: TSOnly<int[]> = [];
  @exports shown = [1];

  take(list: int[]) {
    this.typed = list;
  }

  make() {
    return [1, 2];
  }

  make_any(): any[] {
    return [1];
  }

  either(first: boolean) {
    if (first) return this.typed;
    return [1];
  }

  returned(): int[] {
    const list = [1];
    return list;
  }

  test(first: boolean, data: any) {
    const list = [1, 2];
    this.typed = list;
    this.take(list);
    const other: int[] = list;
    this.typed = this.plain;
    this.typed = this.make();
    this.typed = this.make_any();
    this.typed = first ? list : [1];
    const config = { items: [1, 2] };
    this.typed = config.items;
    const mapped = this.typed.map((n) => n);
    this.take(mapped);

    // Fine: typed on the way, possibly typed, or vouched for.
    this.mixed = this.typed;
    this.typed = this.mixed;
    this.typed = this.either(first);
    this.typed = this.shown;
    this.typed = [1, 2];
    this.typed = range(3);
    const kept = this.typed.filter((n) => n > 1);
    this.take(kept);
    this.typed = data.items;
    this.typed = list as any;
    this.typed.assign(list);
    this.loose = list;
    print(other);
  }
}
