export class AssignmentValue extends Node {
  n: int = 0;

  values(a: int, b: int): void {
    a = b = 1;
    if ((a = b) > 1) print(a);
    let f = () => (this.n += 1);
    let g = () => this.n = 5;
    print(f, g, (b = 2));
    this.n ??= (b = 3);
  }

  fine(a: int): void {
    a = 1;
    ((a += 1));
    for (a = 0; a < 3; a += 1) print(a);
    let f = () => { this.n = 5; };
    gd.match(a, [{ match: 1, do: () => (this.n = 2) }]);
    print(f);
  }
}
