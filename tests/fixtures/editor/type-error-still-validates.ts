export class __CLASS__ extends Node {
  hp?: int;

  test() {
    // type-error — an argument that may be `undefined` (should NOT block Godot validation)
    print(this.hp);
    // Godot-catchable error — missing method on Node (should be reported by Godot)
    this.definitely_not_a_method();
  }
}
