// GDScript's `==` looks into arrays and dictionaries, `===` doesn't.
export class ContentEquality extends Node {
  path: int[] = [];
  bag: Dictionary = {};

  changed(other: int[] | null, data: Dictionary, any_value: any): boolean {
    if (gd.ops.eq(this.path, other) || gd.ops.ne(this.bag, data)) {
      return gd.ops.ne(this.path, [1, 2]) && other !== null;
    }
    if (gd.ops.eq(this.path, any_value)) return this.path[0] === other![0];
    if (any_value === 'text' || gd.ops.eq(any_value, data[0])) return false;
    return (gd.ops.eq(this.bag, data)) === true;
  }
}
