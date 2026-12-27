// @godot-typings
export class ReleasedGame extends Node {
  hp: int = 1;
  loaded: boolean = false;
  hit = gd.signal<[]>();

  load_all(): boolean {
    this.loaded = true;
    return true;
  }
  is_ready(): boolean {
    let count = 0;
    count += 1;
    return this.loaded && count > 0;
  }

  // Left out of a released game.
  asserts(rng: RandomNumberGenerator, list: int[]): void {
    assert(this.load_all());
    assert(this.hit.connect(() => {}) === Error.OK, 'no signal');
    assert(rng.randi() > 0);
    assert(this.is_ready() && this.has_node('A') && list.size() > 0);
    assert(this.hp > 0, `hp ${this.hp}`);
  }

  // The parts of a vector have 32 bits.
  fractions(v: Vector2, c: Color): void {
    print(v.x === 0.7, 0.1 != c.r, v.x === 0.5, v.x > 0.7, this.hp === 0.7);
  }

  // Past the end there is `null` (`missing-element.ts`).
  past_the_end(list: int[], nodes: Node[], i: int): void {
    const x = list[i];
    print(list[i] == null, x !== null, nodes[i] == null, list.get(i) == null);
  }

  // An object that is gone.
  freed(a: Node, b: Node, c: Node): void {
    a.free();
    print('free');
    a.queue_free();
    b.free();
    if (is_instance_valid(b)) b.queue_free();
    c.free();
    c = new Node();
    c.queue_free();
  }
}
