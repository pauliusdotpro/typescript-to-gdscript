// @godot-typings
type Point = { x: float; y: float };
type Sized = { size(): int };

export class DictionaryValues extends Node {
  hp: int = 5;
  spot: Point = { x: 1, y: 2 };

  read(p: Point): float {
    return p.x;
  }
  count(s: Sized): int {
    return s.size();
  }
  health(o: { hp: int }): int {
    return o.hp;
  }

  // An engine value has the members, but is no Dictionary.
  values(v: Vector2, list: int[]): Point {
    this.read(v);
    this.read(Vector2(1, 2));
    this.spot = v;
    this.count(list);
    let own: Point = this.get_window()!.position;
    print(own);
    return this.spot.x > 1 ? v : this.spot;
  }

  // The same further in.
  nested(list: Vector2[], held: { pos: Vector2 }[]): void {
    this.first(list);
    this.of(held);
    this.of([{ pos: { x: 1, y: 2 } }]);
  }
  first(l: Point[]): float {
    return l[0]!.x;
  }
  of(l: { pos: Point }[]): float {
    return l[0]!.pos.x;
  }

  // Number keys and string keys are different in GDScript.
  keys(numbers: Record<int, int>, strings: Record<string, int>, i: int, s: string): void {
    print(strings[i], numbers[i], strings[s], strings[str(i)], numbers[int(s)]);
    strings[i] = 1;
    print(strings.has(i), numbers.has(i), i in strings, i in numbers);
    let written: Record<string, int> = { [i]: 1, [s]: 2, [str(i)]: 3 };
    let own = { 1: 5 };
    written = own;
    numbers = own;
    numbers = strings;
    print(written);
  }

  fine(any_value: any, d: Dictionary, i: int, v: Vector2): void {
    this.read({ x: 1, y: 2 });
    this.read({ x: v.x, y: v.y });
    this.read(any_value);
    this.read(this.spot);
    this.health(this);
    print(d[i], d['1'], d[1], v);
  }
}
