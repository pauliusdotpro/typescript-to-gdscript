export namespace HeaderOneLine {
  // An inner class may name its base in its body.
  export class InBody extends Node2D {
    up(): Node {
      return this.get_parent();
    }
  }
}

export class HeaderOneLine extends Node2D {
  up(): Node {
    return this.get_parent();
  }
}
