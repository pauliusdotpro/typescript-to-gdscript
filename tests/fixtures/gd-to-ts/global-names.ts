export class GlobalNames extends Image {
  // `Image` has a `load` and a `get_size` of its own. A bare call to a name Godot
  // has globally is the global, whatever the class declares.
  texture(): Resource {
    return load("res://icon.svg");
  }

  image(): Error {
    return this.load("res://icon.svg");
  }

  len(_value: string): int {
    return -1;
  }

  measure(): int {
    return len("abc") + this.get_size().x;
  }
}
