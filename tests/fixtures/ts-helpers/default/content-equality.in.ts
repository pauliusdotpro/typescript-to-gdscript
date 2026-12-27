// GDScript's `==` looks into arrays and dictionaries, `===` doesn't.
export class ContentEquality extends Node {
  path: int[] = [];
  bag: Dictionary = {};

  changed(other: int[] | null, data: Dictionary, any_value: any): boolean {
    if (this.path === other || this.bag !== data) {
      return this.path !== [1, 2] && other !== null;
    }
    if (this.path === any_value) return this.path[0] === other![0];
    if (any_value === 'text' || any_value === data[0]) return false;
    return (this.bag === data) === true;
  }
}
