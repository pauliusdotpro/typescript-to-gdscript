// GDScript's `in` and `for … in` on types only the checker knows.
export class TestContainerOps extends Node {
  cells: Dictionary<Vector2i, int> = gd.dict([]);
  by_name: Dictionary<string, int> = {};

  tests(key: string, cell: Vector2i): boolean {
    if (!(this in this.get_children())) {
      return key in this.name;
    }
    if (key in this.by_name && "name" in this) {
      return cell in this.cells;
    }
    return "x" in OS.get_cmdline_args() || 1 in (range(3) as Array<int>);
  }

  loops(): void {
    for (let i of this.get_child_count()) {
      print(i);
    }
    for (let key of this.by_name) {
      print(key);
    }
    for (let letter of this.name) {
      print(letter);
    }
    for (let finger of Input.get_joy_touchpad_fingers(0)) {
      print(finger);
    }
    // Written for `for x: T in …` where the elements were not known to be a T.
    for (let i_value of this.get_child_count()) {
      let i: int = i_value;
      print(i);
    }
    for (let cell_value of this.cells.keys()) {
      // A comment stays.
      let cell: Vector2i = cell_value;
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
    this.cells[cell] = 1;
    this.by_name["a"] = 2;
  }
}
