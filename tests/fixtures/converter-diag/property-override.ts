export namespace PropertyOverride {
  export abstract class Base extends RefCounted {
    get speed(): int {
      return 1;
    }
    size: int = 1;
    abstract get weight(): int;
    abstract height: int;
    fine: int = gd.getset({ value: 1, get: this.get_fine, set: null });
    get_fine(): int {
      return 1;
    }
  }
  export class Child extends Base {
    get speed(): int {
      return 2;
    }
    size: int = gd.getset({ value: 2, get: null, set: (v) => {} });
    get weight(): int {
      return 3;
    }
    height: int = 4;
    get_fine(): int {
      return 2;
    }
  }
}
export class PropertyOverride extends RefCounted {}
