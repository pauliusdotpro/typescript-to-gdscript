// @godot-typings
export class Holder extends RefCounted {
  changed = gd.signal<[]>();
  n: int = 1;
  // Never freed.
  cb = (): int => this.n;
  all = [(): int => 1, (): int => this.n];
  later: (() => int) | null = null;
  let_go: (() => int) | null = null;
  // A method, or no `this`: fine.
  free_one = (): int => 1;
  method_one = this.get_n;

  constructor() {
    this.later = () => this.n;
    this.let_go = () => this.n;
    this.changed.connect(() => this.reset());
    this.changed.connect(() => this.reset(), Object.CONNECT_ONE_SHOT);
    this.changed.connect(this.reset);
  }

  get_n(): int {
    return this.n;
  }

  reset(): void {
    this.let_go = null;
  }

  states(): void {
    let next: () => void = () => {};
    const a = () => {
      next = b;
    };
    const b = () => {
      next = a;
    };
    next = a;
    next();
  }
}
