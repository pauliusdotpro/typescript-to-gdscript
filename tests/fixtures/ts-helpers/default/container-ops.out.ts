// GDScript's `in` and `for … in` on types only the checker knows.
export class TestContainerOps extends Node {
  cells: Dictionary<Vector2i, int> = gd.dict([]);
  by_name: Dictionary<string, int> = {};

  tests(key: string, cell: Vector2i): boolean {
    if (!this.get_children().has(this)) {
      return this.name.contains(key);
    }
    if (key in this.by_name && "name" in this) {
      return cell in this.cells;
    }
    return OS.get_cmdline_args().has("x") || (range(3) as Array<int>).has(1);
  }

  loops(): void {
    for (let i of range(this.get_child_count())) {
      print(i);
    }
    for (let key of this.by_name.keys()) {
      print(key);
    }
    for (let letter of this.name.split("", false)) {
      print(letter);
    }
    for (let finger of Input.get_joy_touchpad_fingers(0)) {
      print(finger);
    }
    // Written for `for x: T in …` where the elements were not known to be a T.
    for (let i of range(this.get_child_count())) {
      print(i);
    }
    for (let cell of this.cells.keys()) {
      // A comment stays.
      print(cell);
    }
    for (let share_value of [1, 2]) {
      let share: float = share_value;
      print(share / 2);
    }
    for (let child of this.get_children()) {
      print(child);
    }
  }

  store(cell: Vector2i): void {
    this.cells.set(cell, 1);
    this.by_name["a"] = 2;
  }
}
