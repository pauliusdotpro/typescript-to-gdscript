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
    let half: float = this.hp / 2;
    let steps: int = this.hp / 4 * 4;
    let nested: float = (this.hp + 1) / 2 / count * 0.5;
    this.speed += count / 2;
    this.position_of(count % 3, count / 3);
    print(half, steps, nested, 2 ** count, count ** 2, maxi(count, 1) / 2);
    print(loose / 2, loose / 2.0, this.level / 2, "%d" % (count / 60));
    loose /= 2;
    this.hp /= 2;
  }

  position_of(x: float, y: float): void {
    print(x, y);
  }
}
