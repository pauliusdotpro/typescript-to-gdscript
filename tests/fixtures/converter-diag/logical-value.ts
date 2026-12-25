// @godot-typings
export class LogicalValue extends Node {
  name_or(a: string, b: string): string {
    return a || b;
  }

  both(a: int, b: string): any {
    let last = a && b;
    print(a || 1, last);
    return () => a || b;
  }

  // Only whether it is true is asked, which `or` and `and` do answer.
  fine(a: int, b: string, c: bool): bool {
    print(a || b ? 1 : 2, !(a && b), bool(a || b));
    if (a || b) print('yes');
    while (a && b) print('no');
    return c || c;
  }
}
