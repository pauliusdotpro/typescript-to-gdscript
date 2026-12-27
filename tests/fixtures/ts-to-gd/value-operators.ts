export class ValueOperators extends Node {
  n: int = 0;
  title: string | null = null;
  list: int[] = [1, 2];
  stats: { a?: int } = {};
  speed: float | null = null;

  load_title(): string {
    return 'loaded';
  }

  defaults(name: string, at: Vector2 | null): void {
    let title = this.title ?? 'none';
    let shown = name || this.title || 'unnamed';
    let place = at ?? Vector2.ZERO;
    let last = this.load_title() && name;
    print(title, shown, place, last);
    this.title ??= this.load_title();
    this.stats.a ??= 1;
    this.stats['a'] ||= 2;
    this.n &&= 5;
    this.speed = this.speed ?? 2;
  }

  assignments(a: int, b: int): int {
    a = b = 1;
    if ((a = b) > 1) print(a);
    this.n = this.list[0] = a;
    this.list[a++] = --b;
    while ((a = this.n) !== 0) this.n = 0;
    for (let i = 0, j = 3; i < j; i++, j--) print(i, j);
    let add = () => (this.n += 1);
    let call = (cb: () => void) => cb();
    call(() => (this.n = 7));
    call(() => this.n++);
    return (this.n++, add());
  }

  bits(k: int, x: float): int {
    k >>>= 2;
    return (k >>> 1) + (x >>> 0);
  }

  objects(x: any): boolean {
    void this.load_title();
    delete this.stats.a;
    if (typeof x === 'number' || typeof x === 'string') return false;
    print(typeof x);
    return typeof x === 'object' && typeof x !== 'undefined';
  }
}
