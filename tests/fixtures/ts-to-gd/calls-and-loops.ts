type Handlers = { go(x: int): int; stop: () => void };

export class CallsAndLoops extends Node {
  a = gd.signal<[v: int]>();
  b = gd.signal<[v: int]>();
  static registry: any[] = [];

  // A method in an object type is a function in a Dictionary.
  handlers(h: Handlers, shaped: { get_name(): string }): void {
    print(h.go(1), shaped.get_name());
    h.stop();
  }

  async each(): Promise<void> {
    for await (const v of [this.a, this.b]) print(v);
  }

  stop_here(): void {
    debugger;
  }

  // `this` in a static member is the class.
  static register(): void {
    this.registry.append(this);
    let cls = this;
    print(cls, [this]);
  }

  static me() {
    return this;
  }

  evals(n: int): int {
    print(gd.eval<int>('n + 1'), [gd.eval<int>('n')]);
    return gd.eval<int>('n if n else 1') * 2;
  }

  // Parentheses mean nothing around a statement.
  statements(): void {
    let x: int = 0;
    (x = 1);
    (x += 2);
    for (x = 0; x < 3; x += 1) print(x);
  }
}
