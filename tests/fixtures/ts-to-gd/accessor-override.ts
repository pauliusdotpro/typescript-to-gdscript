// A property can't be overridden, the functions behind it can: the override
// reaches the field by its bare name too.
export namespace AccessorOverride {
  export abstract class Base extends RefCounted {
    speed: int = gd.getset({
      value: 1,
      get: this.get_speed,
      set: this.set_speed,
    });

    abstract get_speed(): int;

    set_speed(v: int) {
      this.speed = v;
    }
  }

  export class Fast extends Base {
    get_speed(): int {
      return this.speed * 10;
    }

    set_speed(speed: int) {
      this.speed = speed + 1;
    }
  }
}

export class AccessorOverride extends RefCounted {
  measure(): int {
    let fast = new AccessorOverride.Fast();
    fast.speed = 4;
    return fast.speed;
  }
}
