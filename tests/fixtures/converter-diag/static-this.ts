export namespace StaticThis {
  export class A extends RefCounted {
    static count: int = 0;
    static make(): A {
      A.count += 1;
      this.count += 1;
      return new this();
    }
    static tag(): string {
      return 'A';
    }
    static label(): string {
      return this.tag();
    }
  }
  export class B extends A {}
  export class C extends B {
    static tag(): string {
      return 'C';
    }
  }
  // No subclass, so `this` is this class.
  export class Alone extends RefCounted {
    static make(): Alone {
      return new this();
    }
  }
}
export class StaticThis extends RefCounted {
  made = StaticThis.B.make();
}
