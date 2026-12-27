// GDScript drops the fraction of two ints; what goes on with it has to say so.
export class TestIntDivision extends Node {
  hp: int = 7;
  speed: float = 2.5;
  level = 5;

  straight(cells: Array<int>): int {
    let half: int = this.hp / 2;
    let next: int = this.hp / 2 + 1;
    let exact: float = this.hp / 2.0;
    print(cells[this.hp / 2], half, next, exact, this.speed / 2);
    return this.hp / 3;
  }

  told(count: int, loose: any): void {
    let half: float = int(this.hp / 2);
    let steps: int = int(this.hp / 4) * 4;
    let nested: float = int(int((this.hp + 1) / 2) / count) * 0.5;
    this.speed += int(count / 2);
    this.position_of(count % 3, int(count / 3));
    print(half, steps, nested, int(2 ** count), count ** 2, int(maxi(count, 1) / 2));
    print(gd.ops.div(loose, 2), loose / 2.0, gd.ops.div(this.level, 2), gd.ops.rem("%d", int(count / 60)));
    loose = gd.ops.div(loose, 2);
    this.hp /= 2;
  }

  position_of(x: float, y: float): void {
    print(x, y);
  }
}
