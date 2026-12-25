// What the typings accept and reject where Godot has a rule of its own.

export class EngineApiTest extends Node2D {
  hit = gd.signal<[damage: int]>();

  // The type of a literal argument is not the type of the result
  number_functions() {
    let a = max(0, 5);
    a = 3;
    let b = abs(-5);
    b = 3;
    if (b === 5) print(b);
    let c = lerp(0, 10, 0.5);
    c = 3;
    let d = clamp(7, 0, 5);
    d = snapped(7, 5);
    d = round(2.5);
    let best = min(1, 2);
    for (const v of [3, 4]) best = min(best, v);
    const v: Vector2 = clamp(Vector2(5, 5), Vector2(), Vector2(1, 1));
    const w: Vector3i = abs(Vector3i(-1, 0, 0));
    // @ts-expect-error Vector2 and float don't mix
    lerp(0, Vector2(), 0.5);
    print(a, b, c, d, v, w);
  }

  // int and float are both `number`, the results are not
  integer_vectors(n: int, f: float) {
    const cell = Vector2i(1, 2);
    const scaled: Vector2i = gd.ops.mul(cell, 2);
    const by_variable: Vector2i = gd.ops.mul(cell, n);
    const by_float: Vector2 = gd.ops.mul(cell, f);
    const from_left: Vector3i = gd.ops.mul(2, Vector3i(1, 2, 3));
    const halved: Vector2 = gd.ops.div(cell, 2.0);
    // Without a type to go to, the literal decides
    const a = gd.ops.mul(cell, 2);
    a.clampi(0, 1);
    const b = gd.ops.mul(cell, 2.5);
    b.normalized();
    // @ts-expect-error `n` may be an int or a float to TypeScript
    gd.ops.mul(cell, n).normalized();
    const sum: Vector2i = gd.ops.add(gd.ops.mul(cell, n), cell);
    // @ts-expect-error never a Vector3
    const wrong: Vector3 = gd.ops.mul(cell, n);
    // @ts-expect-error a fraction gives a Vector2
    const fraction: string = gd.ops.mul(cell, 2.5);
    // @ts-expect-error no such operator
    gd.ops.mul(cell, Vector3());
    print(scaled, by_variable, by_float, from_left, halved, sum, wrong, fraction);
  }

  equality(value: unknown) {
    const a: boolean = gd.ops.eq(Vector2(), value);
    const b: boolean = gd.ops.ne(value, 'x');
    // @ts-expect-error never equal
    gd.ops.eq(Vector2(), 'x');
    print(a, b);
  }

  // `[i]` on everything Godot indexes
  indexing(i: int) {
    const ints = PackedInt32Array([1, 2]);
    ints[0] = ints[i] + 1;
    const points = PackedVector2Array([Vector2()]);
    const x: float = points[0].x;
    const name: string = PackedStringArray(['a'])[0];
    const axis: float = Vector2(1, 2)[0];
    const row: Vector3 = Basis()[0];
    const red: float = Color.RED[0];
    // @ts-expect-error holds numbers
    ints[0] = 'x';
    // @ts-expect-error cannot be indexed
    Rect2()[0];
    print(x, name, axis, row, red);
  }

  // `null` clears a value, or is the default
  null_arguments(state: PhysicsDirectBodyState3D) {
    new Tree().create_item(null, 0);
    new TabBar().add_tab('x', null);
    new MeshInstance3D().set_surface_override_material(0, null);
    Input.set_custom_mouse_cursor(null);
    // The engine guarantees this one
    state.get_space_state().intersect_ray(new PhysicsRayQueryParameters3D());
    // @ts-expect-error and refuses null here
    this.add_child(null);
    // @ts-expect-error no object may have this id
    instance_from_id(5).get_class();
  }

  constructors_and_statics() {
    const a: string = String.num(3.14159, 2) + String.chr(65);
    const b: string = String.humanize_size(2048);
    const s: Signal<[int]> = Signal(this, 'hit');
    const empty = Signal();
    // @ts-expect-error GDScript has no `Signal.new()`
    new Signal();
    const ints: int[] = Array(PackedInt32Array([1]));
    const names: string[] = Array(PackedStringArray(['a']));
    const typed: int[] = Array<int>(range(3), Variant.Type.TYPE_INT, '', null);
    // @ts-expect-error GDScript has no such constructor
    Array(1, 2);
    print(a, b, s, empty, ints, names, typed, StringName());
  }

  properties() {
    new Control().anchors_preset = 15;
    const curve = new Curve2D();
    const point: Vector2 = curve['point_0/position'];
    // @ts-expect-error not a point
    curve['point_x/position'];
    new EditorSpinSlider().set_deferred_drag_mode_enabled();
    this.create_tween().tween_property(this, NodePath('position:x'), 5, 1);
    const settings: GodotObject = ProjectSettings;
    const copy: Sprite2D = new Sprite2D().duplicate();
    print(point, settings, copy);
  }

  // Engine classes are told apart by name, not by what they contain
  nominal_types(box: BoxContainer, either: HBoxContainer | VBoxContainer) {
    // @ts-expect-error a sibling
    const h: HBoxContainer = new VBoxContainer();
    // @ts-expect-error the parent
    const v: VBoxContainer = box;
    // @ts-expect-error same members, other element size
    const floats: PackedFloat32Array = PackedFloat64Array([1]);
    // @ts-expect-error `CanvasItem` is abstract
    new CanvasItem();
    // The branch without `instanceof` keeps the rest
    if (box instanceof HBoxContainer) print(1);
    else box.get_child_count();
    if (either instanceof HBoxContainer) print(1);
    else either.get_child_count();
    print(h, v, floats);
  }
}

export class AnnotationTest extends Node {
  @export_range(0, 10) speed: float = 1;
  @export_range(0, 10) maybe: int | null = null;
  @export_range(0, 10) values: int[] = [];
  @export_range(0, 10) anything: unknown = 5;
  @export_file('*.txt') path: string = '';
  @export_enum('a', 'b') mode: 'a' | 'b' = 'a';
  @export_tool_button('Run') run: Callable = Callable();
  @export_range(0, 10)
  get level(): int {
    return this.level;
  }
  set level(v: int) {
    this.level = v;
  }
  @onready label = this.get_node('Label');
  @rpc('any_peer', 'reliable', 'call_local', 2) move() {}

  // @ts-expect-error a slider for a string
  @export_range(0, 10) name_of: string = '';
  // @ts-expect-error a file picker for a number
  @export_file('*.txt') count: int = 1;
  // @ts-expect-error a typo
  @rpc('any_pier') jump() {}
}

export class NoNodeTest extends Resource {
  // @ts-expect-error a Resource has no `_ready`
  @onready size: int = 1;
}
