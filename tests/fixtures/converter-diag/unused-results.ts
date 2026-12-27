// @godot-typings
export class UnusedResults extends Node2D {
  names: string[] = ['a'];

  nothing(v: Vector2, s: string): void {
    v.normalized();
    s.to_upper();
    this.position.rotated(1);
    this.names.slice(1);
    s.length();
    gd.ops.mul(v, 2);
  }

  // Without `()`, a method is not its result.
  methods(s: string): string {
    const count = s.length;
    print(this.names.size, count);
    return `${this.title} ${this.names.is_empty}`;
  }
  title(): string {
    return 'a';
  }

  fine(s: string): Callable {
    this.names.map((name) => print(name));
    this.names.append('b');
    this.names.pop_back();
    this.get_children();
    print(s.to_upper(), this.names.size());
    this.names.filter(s.contains);
    const add = this.names.append;
    add('c');
    return this.names.clear;
  }
}
