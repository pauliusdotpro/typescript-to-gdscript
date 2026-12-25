// A `:=` comment stands where GDScript inferred the type of a `var x := …`.
export class TestInferredTypes extends Node2D {
  count/*:=*/ = this.get_child_count();
  turn/*:=*/ = this.rotation / 2;
  untyped = this.rotation;
  settings/*:=*/ = { a: 1 };
  guarded: /*:=*/unknown = gd.getset</*:=*/unknown>({
    value: this.get_child_count(),
    get: null,
    set: (value) => {
      this.guarded = value;
    },
  });

  own(): float {
    return 1.0;
  }

  f(step/*:=*/ = PI, list: Array<int>): void {
    let whole/*:=*/ = list[0] + 1;
    let mixed/*:=*/ = whole * step;
    let chained/*:=*/ = mixed;
    let called/*:=*/ = this.own();
    let shifted/*:=*/ = whole << 2;
    let half/*:=*/ = whole > 1 ? 1 : 2;
    let ratio/*:=*/ = this.position.x;
    let place/*:=*/ = this.position;
    let label/*:=*/ = this.name;
    let shown/*:=*/ = this.visible && whole > 1;
    let parent/*:=*/ = this.get_tree();
    let made/*:=*/ = new Node2D();
    let node/*:=*/ = this.get_node("Child");
    let values/*:=*/ = [1, 2];
    for (let i of range(3)) {
      let next/*:=*/ = i + 1;
      print(next);
    }
    let loose: any = null;
    let scaled/*:=*/ = loose * 0.5;
    print(scaled);
    let bigger/*:=*/ = max(whole, 3);
    print(whole, mixed, chained, called, shifted, half, ratio, place, label);
    print(shown, parent, made, node, values, bigger, this.settings, step);
  }
}
