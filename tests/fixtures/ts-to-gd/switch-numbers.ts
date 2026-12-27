type Item = { kind: int; tint: SwitchNumbers.Tint };

export class SwitchNumbers extends Node {
  hp = 10;
  limit: int = 4;

  // GDScript's `match` tells `1` from `1.0`. A type hint says which one it is.
  int_parameter(n: int) {
    switch (n) {
      case 1:
      case 2.0:
        print('int');
    }
  }

  float_parameter(n: float) {
    switch (n) {
      case 1:
      case -2:
      case 0.5:
      case SwitchNumbers.LIMIT:
        print('float');
    }
  }

  // Nothing says it here: a dictionary holds what it was given.
  unknown_kind(item: Item, value: any) {
    switch (item.kind) {
      case 1:
        print('one');
        break;
      case SwitchNumbers.LIMIT:
        print('limit');
    }
    switch (item.tint) {
      case SwitchNumbers.Tint.RED:
        print('red');
    }
    switch (value) {
      case 1:
      case 'one':
      case null:
        print('one');
    }
  }

  // Godot takes only names and constants as a pattern.
  computed(n: number, item: Item) {
    switch (n) {
      case this.limit:
        print('limit');
        break;
      case item.kind:
      case this.hp * 2:
        print('kind');
    }
    switch (true) {
      case n > 10:
        print('high');
        break;
      case n > 3 && this.hp > 0:
      case n < 0:
        print('mid');
        break;
      default:
        print('low');
    }
  }

  // A `case` asks for the same object, a pattern for the same content.
  same_object(list: int[], other: int[]) {
    switch (list) {
      case other:
        print('same');
    }
  }
}

export namespace SwitchNumbers {
  export const LIMIT: int = 3;
  export enum Tint {
    RED,
    BLUE,
  }
}
