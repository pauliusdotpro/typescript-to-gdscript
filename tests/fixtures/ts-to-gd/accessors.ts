/** A script whose properties carry annotations, comments and accessors. */
export class Accessors extends Node {
  /** Hit points. */
  @exports
  hp: int = gd.getset({
    value: 5,
    get: null,
    // The parameter is named after the property.
    set: (hp) => {
      this.hp = maxi(hp, 0);
    },
  });

  @export_range(0, 10) mp: int = gd.getset({
    value: 1,
    get: this.get_mp,
    set: this.set_mp,
  });

  get_mp(): int {
    let mp = this.mp;
    return mp;
  }

  set_mp(mp: int) {
    this.mp = mp;
  }

  /** Level. */
  @exports
  get level(): int {
    return this.level;
  } // after the getter
  // Clamped.
  set level(level: int) {
    const clamp_it = () => clampi(level, 1, 99);
    this.level = clamp_it();
  }

  // Decorators on the setter, and the setter first.
  @export_group('Extra')
  @exports
  set title(value: string) {
    this.title = value;
  }
  get title(): string {
    return this.title;
  }

  // @gd.eval: @export
  get raw_exported(): int {
    return this.raw_exported;
  }

  // Godot can't export a property without a type.
  @exports
  get untyped() {
    return this.name_of(this) as unknown;
  }

  @onready kid_count: int = gd.getset({
    value: this.get_child_count(),
    get: null,
    set: (v) => {
      this.kid_count = v;
    },
  });

  static busy: bool = gd.getset({
    value: false,
    get: null,
    set: (v) => {
      Accessors.busy = v;
      Accessors.changes += 1;
    },
  });

  static changes: int = 0;

  static get doubled(): int {
    return Accessors.doubled * 2;
  }
  static set doubled(v: int) {
    this.doubled = v;
  }

  static shared: int = gd.getset({
    value: 1,
    get: null,
    set: Accessors.set_shared,
  });

  static set_shared(v: int) {
    Accessors.shared = v;
  }

  // The parameter Godot needs must not hide the field.
  value: int = gd.getset({
    value: 1,
    get: null,
    set: () => {
      this.value = 3;
    },
  });

  get callback(): Callable {
    return this.callback;
  }
  set callback(v: Callable) {
    this.callback = v;
    this.callback();
  }

  // A lambda reads the field where there is no getter to run again.
  watched: int = gd.getset({
    value: 1,
    get: null,
    set: (v) => {
      this.watched = v;
      const read = () => this.watched;
      print(read());
    },
  });

  // Written with brackets, it is still the field.
  indexed: int = gd.getset({
    value: 1,
    get: () => this['indexed'],
    set: (v) => {
      this['indexed'] = v + 1;
    },
  });

  @warning_ignore('unused_signal')
  changed = gd.signal<[to: int]>();

  name_of(node: Node): string {
    return str(node.name);
  }
}
