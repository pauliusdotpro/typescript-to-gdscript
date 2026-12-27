// @godot-typings
export class SharedMethods extends Node {
  list: int[] = [3, 1, 2];
  handlers: Callable[] = [];
  at: Vector2 = Vector2(1, 2);

  arrays(any_list: any): void {
    print(any_list.find((x: int) => x > 1));
    print(any_list.find(this.keep));
    if (this.list.find(3)) print('found');
    print(this.list.map((x, i: int = 0) => x + i));
    print(this.list.reduce((sum, x, i: int = 0) => sum + x + i, 0));
    print(this.list.reduce((a: int | null, x) => a != null ? a : x, null));
    print(this.list.sort());
    any_list.sort((a: int, b: int) => a - b);
  }
  changed(other: int[]): void {
    this.list.map((x) => this.list.append(x));
    this.list.map((x) => other.append(x));
    this.list.duplicate().filter((x) => {
      this.list.erase(x);
      return true;
    });
  }
  scale(x: int, by: int = 2): int {
    return x * by;
  }
  scaled(): int[] {
    return this.list.map(this.scale);
  }
  keep(x: int): boolean {
    return x > 1;
  }

  texts(s: string, any_text: any): void {
    print(s.split(), any_text.split(',', 2));
    print(s.substr(-2), s.substr(-3, 2));
    print(s.match('b'), s.match('^a*b$'));
    print(s.replace('a', '[$&]'));
  }

  functions(f: Callable): void {
    print(f.call(null, 1), f.bind(null, 1));
  }

  json(node: Node): void {
    print(JSON.stringify(node));
    print(JSON.stringify({ a: 1, on: { hit: () => 1 } }));
    print(JSON.stringify([this]));
    print(JSON.stringify({ at: this.at, by: this.owner }));
  }

  untyped(x: any): void {
    x.push(1);
    print(x.length, x.join('-'), x.toUpperCase());
    x.length = 0;
    print((x as unknown[]).keys());
  }

  fine(x: any, f: Callable): void {
    print(this.handlers.find(f));
    print(this.list.find(3) !== -1, this.list.map((n) => n * 2));
    this.list.sort();
    this.list.reverse();
    this.list.sort_custom((a, b) => a < b);
    print('a,b'.split(','), 'abc'.split(''), 'abc'.substr(1), 'a.png'.match('*.png'));
    print('a'.replace('a', '$5'), f.call(null), f.bind(1));
    print(JSON.stringify({ a: [1, null], v: this.name }));
    x.append(1);
    x.length = this.list.size();
    print(','.join(['a']), x.start_connection());
  }
}
