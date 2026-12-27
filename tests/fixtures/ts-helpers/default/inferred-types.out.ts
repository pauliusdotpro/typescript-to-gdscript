// A `:=` comment stands where GDScript inferred the type of a `var x := …`.
export class TestInferredTypes extends Node2D {
  count: int = this.get_child_count();
  turn: float = this.rotation / 2;
  untyped = this.rotation;
  settings = { a: 1 };
  guarded: int = gd.getset<int>({
    value: this.get_child_count(),
    get: null,
    set: (value) => {
      this.guarded = value;
    },
  });

  own(): float {
    return 1.0;
  }

  f(step: float = PI, list: Array<int>): void {
    let whole: int = list[0] + 1;
    let mixed: float = whole * step;
    let chained: float = mixed;
    let called: float = this.own();
    let shifted: int = whole << 2;
    let half: int = whole > 1 ? 1 : 2;
    let ratio: float = this.position.x;
    let place: Vector2 = this.position;
    let label: string = this.name;
    let shown: boolean = this.visible && whole > 1;
    let parent: SceneTree = this.get_tree();
    let made: Node2D = new Node2D();
    let node: Node | null = this.get_node("Child");
    let values = [1, 2];
    for (let i of range(3)) {
      let next: int = i + 1;
      print(next);
    }
    let loose: any = null;
    let scaled = loose * 0.5;
    print(scaled);
    let bigger: int = max(whole, 3);
    print(whole, mixed, chained, called, shifted, half, ratio, place, label);
    print(shown, parent, made, node, values, bigger, this.settings, step);
  }
}
