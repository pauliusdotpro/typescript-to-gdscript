export class Foo extends Node {
  // Two ways lead to the last line, and the `break` skips it.
  several_ways(x: int) {
    switch (x) {
      case 1:
        if (x > 0) {
          if (x > 1) break;
          print('one');
        }
        print('after');
    }
  }

  // JavaScript goes on into the next case, a `match` branch ends.
  runs_into_the_next(x: int) {
    switch (x) {
      case 1:
        print('one');
      case 2:
        if (x > 0) return;
      case 3:
        while (x > 0) {
          if (x === 5) break;
        }
      default:
        print('other');
    }
  }

  // None of these does.
  ends(x: int): int {
    for (const y of [1, 2]) {
      switch (x) {
        case 1:
          return 1;
        case 2:
          print('two');
          break;
        case 3:
          continue;
        case 4:
          if (y > 1) return 2;
          else break;
        case 5: {
          while (true) {
            if (y > 1) return 3;
          }
        }
        case 6:
        case 7:
          switch (x) {
            case 6:
              return 6;
            default:
              return 7;
          }
        case 8:
          print('eight');
        case 9:
        case 10:
      }
    }
    return 0;
  }

  // A new array is never the value.
  literal(x: int[]) {
    switch (x) {
      case [1]:
        print('never');
    }
  }
}
