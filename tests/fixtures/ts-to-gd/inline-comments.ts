// About the namespace.
export namespace InlineComments { // opening the namespace
  export const SIZES = [
    1, // one
    // above two
    2,
    3 /* three */, 4 /* four */,
  ];
  export const LIMIT /* no type */ = 3; // three
  /** One row. */
  export namespace Row { // opening the inner namespace
    export const WIDTH = 2;
  }
  // between the two halves
  export class Row extends RefCounted {
    /** Its cells. */
    cells: int[] = [];
  }
  // closing the namespace
}

export class InlineComments extends Node { // opening the class
  @export_group('Movement')
  /** In pixels per second. */
  @exports
  speed: float = 1.0; // trailing field
  @warning_ignore('unused_signal') // why it is ignored
  /** Sent when it stops. */
  stopped = gd.signal<[/* where */ at: Vector2]>();

  /** Comments of every kind. */
  run(/* how many */ count: int, done: boolean): int { // opening the method
    let total: int = 0; // trailing let
    // above the call
    print(count, /* argument */ total); // after the call
    print(
      count, // first
      // above the second
      total,
    );
    print(/* nothing to print */);
    if (count > /* zero */ 0) { // on the if
      total += 1; /* a block comment */
    } // after the if
    // above the else
    else if (done) { // on the else if
      total += 2;
    } else { // on the else
      // only a comment
    }
    if (done) // without braces
      total += 1; // the only statement
    const names = {
      a: 1, // one
      // above b
      b: [2, /* three */ 3],
    }; // after the dictionary
    for (const name of names.keys()) { // on the for
      print(name); /* between */ print(total);
    }
    while (total > 10) { /* on the while */ total -= 1; }
    switch (count) { // on the switch
      case 1: // on the case
        return 1; // returned
      // above the default
      default:
        total += 1;
      // closing the switch
    }
    const later = () => { // on the lambda
      print(total); // in the lambda
    }; // after the lambda
    later();
    gd.match(count, [ // on the match
      { match: 2, do: () => { print(2); /* in the case */ } },
    ]);
    { // on the block
      total += 1;
      // closing the block
    }
    return total // no semicolon
      + 1; // after the operator
  } // after the method
  // #region Folded in both editors
  folded(): void {
    //#region without a space
    print(1);
    //#endregion
  }
  // #endregion
  // closing the class
}
