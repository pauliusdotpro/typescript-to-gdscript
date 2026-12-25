export class Precedence extends Node {
  alive: bool = true;
  hp: int = 5;
  cb: Callable = () => 1;

  // GDScript's precedence differs from TypeScript's. Parentheses appear where
  // it would group differently, and nowhere else.
  ternaries(a: bool, b: bool): void {
    let state = this.alive ? (this.hp < 10 ? 'low' : 'ok') : 'dead';
    let bare = this.alive ? this.hp < 10 ? 'low' : 'ok' : 'dead';
    let chain = a ? 1 : b ? 2 : 3;
    let condition = this.hp || b ? 'some' : 'none';
    print(state, bare, chain, condition, a ? b ? 1 : 2 : 3);
  }

  powers(x: int, y: int): void {
    print(x ** y ** 2, (x ** y) ** 2, -(x ** 2), (-x) ** 2, x ** -y);
    print(x * y ** 2, (x * y) ** 2, -x * y);
  }

  comparisons(a: bool, b: bool, x: int, y: int, d: Dictionary<string, int>): void {
    print(!a === b, a === !b, a === !b === b, !(a === b));
    print(x > y !== y > x, a === x > y, (a === b) === (x > y));
    print('k' in d === true, !('k' in d), !a && !b, !(a && b));
    print(x === y && a || b, (a || b) && x !== y);
  }

  types(node: Node, a: bool, x: int): void {
    print(node instanceof Node2D === a, !(node instanceof Node2D), !(node instanceof Node2D) && a);
    print(gd.is(x, int) === a, gd.as(x, float) / 2, gd.as(a ? x : 1, float));
    print(gd.as(node, Node2D)!.position, x + gd.eval<int>('1 if a else 2'));
  }

  bits(x: int, y: int): void {
    print((x & y) === 0, x & y | 1, x & (y | 1), x ^ y << 1, ~x & y, -(-x), - -x);
  }

  async waiting(): Promise<void> {
    print((await this.later()) + 1, -(await this.later()), await this.later() * 2);
    print((await this.later()).to_string());
  }

  async later(): Promise<any> {
    await this.get_tree().process_frame;
    return 1;
  }

  lambdas(a: bool): void {
    let f = a ? () => 1 : () => 2;
    print((() => 1)(), f(), `a${this.hp}`.to_upper(), `a${this.hp}` + 'b');
  }

  // The parentheses in the source stay, needed or not.
  own_parentheses(x: int, y: int): int {
    return (x * y) + (y) - (x + y);
  }
}
