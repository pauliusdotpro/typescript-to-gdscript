export class BindingPositions extends Node {
  x: int = 0;

  parameters({ a, b }: { a: int; b: int }, [c]: int[]): void {
    let f = ({ d }: { d: int }) => d;
    print(a, b, c, f);
  }

  loops(list: int[], y: int): void {
    for (const [k] of [[1]]) print(k);
    for (y of list) print(y);
    for (this.x of list) print(this.x);
    for (const z of list) print(z);
  }

  disposed(): void {
    using file = null as any;
    print(file);
  }

  async disposed_later(): Promise<void> {
    await using file = null as any;
    print(file);
  }
}
