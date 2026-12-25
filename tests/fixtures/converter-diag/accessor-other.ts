// @godot-typings
export class AccessorOther extends RefCounted {
  // A read in the setter runs the getter, and a write in the getter the setter.
  get twice(): int {
    return this.twice * 2;
  }
  set twice(v: int) {
    this.twice = this.twice + v;
  }

  get lazy(): int {
    if (this.lazy === 0) this.lazy = 5;
    return this.lazy;
  }
  set lazy(v: int) {
    if (v === this.lazy) return;
    this.lazy = v;
  }

  referred: int = gd.getset({
    value: 1,
    get: this.get_referred,
    set: this.set_referred,
  });
  get_referred(): int {
    return this.referred * 2;
  }
  set_referred(v: int) {
    this.referred += v;
  }

  // Fine: the other accessor only returns or stores the field.
  get plain(): int {
    return this.plain;
  }
  set plain(v: int) {
    if (v !== this.plain) this.plain = v;
  }

  cached: int = gd.getset({
    value: 0,
    get: () => {
      if (this.cached === 0) this.cached = 5;
      return this.cached;
    },
    set: null,
  });

  // Fine: the value is kept elsewhere, and running the getter is what it says.
  _hp: int = 1;
  get hp(): int {
    return this._hp;
  }
  set hp(v: int) {
    this._hp = v;
    if (this.hp > 5) this._hp = 5;
  }
}
