export namespace DictKeys {
  export const ZERO: int = 0;
  export const ONE: int = 1;
  // An object literal has string keys only.
  export const BY_CONSTANT = gd.dict([
        [ZERO, "zero"],
        [ONE, "one"],
      ]);
}

export class DictKeys extends Node {
  keys(): void {
    let numbers = gd.dict([
      [0, "a"],
      [1.5, "b"],
    ]);
    let strings = {"a": 1, "b c": 2};
    let mixed = gd.dict([
      [0, "a"],
      ["b", "c"],
    ]);
    let typed: Dictionary<int, string> = gd.dict([
      [1, "one"],
    ]);
    let other = {
      [-1]: "minus",
      [StringName('s')]: "name",
    };
    let noted = {
      // Before the first.
      "a": 1, // behind a
      "b": 2,
      // at the end
    };
    print(numbers, strings, mixed, typed, other, noted);
  }
}
