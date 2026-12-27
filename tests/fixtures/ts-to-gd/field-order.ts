export namespace FieldOrder {
  export class Unit extends Node {
    base: int = 1;

    constructor(base: int = 5) {
      super();
      this.base = base;
      this.setup();
    }

    setup(): void {}
  }

  // No constructor of its own: it gets one, for the fields that can tell.
  export class Soldier extends Unit {
    // What `Unit` never sees stays here.
    speed: int = 4;
    names: string[] = [];
    /** Reads what the constructor of `Unit` sets. */
    twice: int = this.base * 2;
    @exports armor: int = 3;
    @onready late: int = this.base;

    setup(): void {
      this.armor = 9;
    }
  }

  // The fields go behind `super()`, in front of the rest.
  export class Captain extends Soldier {
    rank: int = this.twice + 1;

    constructor() {
      const start: int = 7;
      super(start); // to Unit
      this.rank += 1;
    }
  }
}

export class FieldOrder extends RefCounted {}
