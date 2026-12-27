// Everyday code: the converter sees that nothing in a line can change what the
// same line reads, so no line gets a variable in front of it.
export namespace OrdinaryOrder {
  export class Bullet extends Node2D {
    speed: float;

    constructor(speed: float) {
      super();
      this.speed = speed;
      this.visibility_changed.connect(this.update);
    }

    update(): void {
      this.rotation = this.speed;
    }
  }
}

export class OrdinaryOrder extends Node2D {
  bullets: OrdinaryOrder.Bullet[] = [];
  velocity: Vector2 = Vector2.ZERO;
  hp: int = 10;
  target: Node2D | null = null;
  scores: Dictionary<string, int> = {};

  reset(): void {
    this.bullets = [];
    this.velocity = Vector2.ZERO;
    this.scores = {};
    this.target = null;
  }

  half_of_hp(): float {
    return this.hp / 2.0;
  }

  way_to(node: Node2D): float {
    return this.position.distance_to(node.position);
  }

  _process(delta: float) {
    this.bullets.append(new OrdinaryOrder.Bullet(this.half_of_hp()));
    this.bullets[0] = new OrdinaryOrder.Bullet(1);
    this.position = gd.ops.add(this.position, gd.ops.mul(this.velocity, delta));
    this.position.x += this.velocity.x * delta;
    this.hp -= maxi(1, roundi(this.half_of_hp() * delta));
    this.scores['total'] = this.hp + this.bullets.size();
    this.velocity = this.velocity.limit_length(this.half_of_hp());
    if (this.target && this.way_to(this.target) < this.half_of_hp()) {
      this.target.look_at(this.get_global_mouse_position());
    }
    this.get_tree().call_group('enemies', 'hit', this.hp);
    this.tree_exiting.connect(this.on_exit.bind(this.hp));
    print(this.hp, this.half_of_hp(), this.name, randf() * this.hp);
  }

  on_exit(last: int): void {
    print(last);
  }
}
