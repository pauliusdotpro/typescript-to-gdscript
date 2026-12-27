// TypeScript wants this `super()`, and Godot refuses it: the engine class has
// no `_init` to call. So it is left out, with its comment kept.
export class SuperEngineBase extends Node2D {
  constructor() {
    // nothing above
    super();
    print("built");
  }
}
