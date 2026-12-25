export namespace Containers {
  export const NAMES = ["a", "b"];
}

export class Containers extends Node {
  tests(list: Array<int>, packed: PackedStringArray, text: string, d: Dictionary, n: int): boolean {
    if (![1, 2].has(n)) {
      return list.has(n);
    }
    if (packed.has("a") && text.contains("b")) {
      return "a" in d;
    }
    return !Containers.NAMES.has("a") && "name" in this;
  }

  loops(d: Dictionary<string, int>, text: string, n: int, list: Array<any>, whole: Array<int>): void {
    for (let key of d.keys()) {
      print(key);
    }
    for (let i of range(n)) {
      print(i);
    }
    for (let i of range(3)) {
      print(i);
    }
    for (let letter of text.split("", false)) {
      print(letter);
    }
    // The type of a loop variable converts, where it is not the elements' own.
    for (let x_value of [1, 2, 3]) {
      let x: float = x_value;
      print(x / 2);
    }
    for (let name_value_value of list) {
      let name_value: string = name_value_value;
      print(name_value);
    }
    for (let i of whole) {
      print(i);
    }
    for (let key of d.keys()) {
      print(key);
    }
    for (let child of this.get_children()) {
      print(child);
    }
  }

  stop(): void {
    debugger;
  }
}
