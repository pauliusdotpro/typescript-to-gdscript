export namespace CommentPlaces {
  // --- constants ---
  /** Limit doc. */
  export const LIMIT: float = 1.0; // behind limit
  // behind inner
  export class Inner extends RefCounted {
    /** Value doc. */
    value: int = 1; // behind value
    // at the end of inner
  }
}

// About the file.
// behind the header
/** Class doc. */
/**  */
/** More of it. */
export class CommentPlaces extends Node {
  /** Speed doc. */
  /** and more */
  @exports
  speed: int = 1;
  other: int = 2; // behind other

  f(m: int): void {
    // behind f
    // behind match
    switch (m) {
      // before a branch
      case 0:
        // behind a branch
        print(0); // behind a statement
        // at the end of a branch
      case 1:
        {
        // only this
        }
    }
    if (m) {
      // behind if
    } else if (m > 1) {
      // behind elif
    } else {
      // behind else
      print(m);
    }
    for (let i of range(m)) {
      // behind for
      print(i);
    }
    // inside
    // behind an operand
    let sum: int = (m + 1);
    print(sum, [
      // opens a list
      1, // behind an element
    ]);
    // at the end
  }

  // at the end of the class
}
