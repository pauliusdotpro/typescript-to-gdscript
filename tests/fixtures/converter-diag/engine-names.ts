// @godot-typings
export class EngineNames extends Node {
  _Ready(): void {}
  _enterTree(): void {}
  _proccess(_delta: float): void {}

  _process(_delta: float): void {}
  _on_ready(): void {}
  _exit(): void {}
  // Called by its own name, so it is meant.
  _Input(): void {}
  run(): void {
    this._Input();
  }

  objects(): void {
    const o: any = new Object();
    o.a = 1;
    const made = new Object();
    print({ __proto__: made });
    made.free();
  }
}
