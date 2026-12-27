export class SwitchBreak extends Node {
  // A `match` branch ends by itself, so a `break` at the end of a case
  // leaves nothing behind.
  at_the_end(x: int) {
    switch (x) {
      case 1:
        print('one');
        break; // done
      case 2: {
        print('two');
        break;
      }
      case 3:
        break;
      default:
        print('other');
        break;
    }
  }

  // The rest of the case goes into the other side of the `if`.
  in_the_middle(x: int) {
    switch (x) {
      case 1:
        if (x > 0) {
          break;
        }
        print('after');
        break;
      case 2:
        if (x > 0) {
          print('leaves');
          break;
        }
        print('after');
        break;
      case 3:
        if (x > 5) {
          print('big');
          break;
        } else if (x > 4) {
          print('goes on');
        } else {
          // nothing to do
          break;
        }
        print('after');
        break;
      default:
        if (x > 5) {
          print('big');
          break;
        } else {
          print('small');
          break;
        }
    }
    print('done');
  }

  // The `switch` sits in a loop. Emitted as it is, the `break` would leave
  // the `while`.
  in_a_loop(x: int) {
    while (x > 0) {
      switch (x) {
        case 1:
          break;
        case 2:
          x -= 1;
          continue;
      }
      x -= 1;
    }
  }

  nested(x: int) {
    switch (x) {
      case 1:
        switch (x + 1) {
          case 2:
            break;
        }
        print(x);
    }
  }

  // This one belongs to the loop inside the case.
  loop_inside_case(x: int) {
    switch (x) {
      case 1:
        let i: int = 0;
        while (i < 10) {
          i += 1;
          if (i > 5) {
            break;
          }
        }
        print(i);
    }
  }
}
