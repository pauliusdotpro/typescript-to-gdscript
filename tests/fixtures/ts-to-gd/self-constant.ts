// An anonymous class has no name in GDScript. Where `self` and the bare name
// mean something else, it goes through a constant for its own script.
export namespace _SelfConstant {
  export class Inner extends RefCounted {
    read(): int {
      return _SelfConstant.count;
    }
  }
}

export class _SelfConstant extends RefCounted {
  static count: int = 5;

  static shadowed(count: int): int {
    return _SelfConstant.count + count;
  }

  static after_a_loop(): int {
    for (let count: int = 0; count < 2; count++) {}
    return _SelfConstant.count;
  }

  static itself(): _SelfConstant {
    return new this();
  }

  static plain(): int {
    return _SelfConstant.count;
  }

  instance(): int {
    return _SelfConstant.count;
  }
}
