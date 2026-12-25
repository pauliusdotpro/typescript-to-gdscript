/** What Godot converts by itself, and values of an unknown type. */
export class Conversions extends Node2D {
  optional(x: int, y?: int): void {}
  defaulted(x: int, y: int = 7): void {}
  required(a: string, b: int): void {}
  mixed(a: string, b?: int, c?: boolean): int {
    return 1;
  }

  test_bind_optional() {
    const button = new Button();
    // The bound value is the first parameter when the signal passes nothing.
    button.pressed.connect(this.optional.bind(4));
    button.pressed.connect(this.defaulted.bind(1));
    button.pressed.connect(this.required.bind('a', 1));
    button.pressed.connect(this.mixed.bind('a', 1));
    const rest: (a?: string, b?: int) => int = this.mixed.bind(true);
    const one: (a: string) => void = this.required.bind(1);
    // @ts-expect-error wrong type
    this.optional.bind('x');
    // @ts-expect-error too many
    this.optional.bind(1, 2, 3);
  }

  test_as_unknown(data: Dictionary, value: unknown, loose: any) {
    const a: Vector2 = gd.as(data['pos'], Vector2);
    const b: Color = gd.as(value, Color);
    const c: PackedStringArray = gd.as(data['names'], PackedStringArray);
    const d: Vector2i = gd.as(loose, Vector2i);
    const e: Node | null = gd.as(value, Node);
    const f: Vector2 = gd.as(Vector2i(1, 2), Vector2);
    // @ts-expect-error Godot converts no string to a vector
    gd.as('x', Vector2);
    // @ts-expect-error nor a color
    gd.as(Color.RED, Vector2);
  }

  test_dict_of_any(loose: any, all: Dictionary<string, Dictionary<string, int>>) {
    const a: Dictionary<string, int> = gd.dict([['a', loose]]);
    const b: Dictionary<Vector2i, int> = gd.dict([[Vector2i(1, 1), loose]]);
    const c: Dictionary<Vector2i, int> | null = gd.dict([]);
    const d = gd.dict<Vector2i, int>([[Vector2i(1, 1), loose]]);
    // The result is never `undefined`, also where that would do.
    const e: Dictionary<string, int> = all['x'] = gd.dict([['a', 1]]);
    // @ts-expect-error wrong value
    const f: Dictionary<string, int> = gd.dict([['a', 'b']]);
    // @ts-expect-error wrong value
    gd.dict<Vector2i, int>([[Vector2i(1, 1), 'a']]);
  }

  test_packed_arrays() {
    const line = new Line2D();
    line.points = [Vector2(0, 0), Vector2(1, 1)];
    line.points = PackedVector2Array();
    const points: PackedVector2Array = line.points;
    const names: string[] = ['a', 'b'];
    const text: string = ', '.join(names);
    const gradient = new Gradient();
    gradient.colors = [Color.RED];
    gradient.offsets = [0, 0.5];
    // @ts-expect-error wrong element
    line.points = ['a'];
    // @ts-expect-error wrong element
    ','.join([1]);
  }

  test_keys_named_like_methods() {
    const settings: Dictionary = { keys: { jump: 'space' }, size: 5 };
    const keys: unknown[] = settings.keys();
    const values: unknown[] = settings.values();
    const size: int = settings.size();
    settings.set(Vector2(1, 1), 1);
    settings.merge({ other: 1 });
    const typed: Dictionary<Node, int> = gd.dict([[this, 1]]);
    const plain: Dictionary = typed;
    const strings: string[] = { a: 1 }.keys();
  }
}
