export class DiscardedLambda extends Node {
  cb: (() => int) | null = null;

  // The operand is replaced by `null`, and its lambda's body with it. That
  // used to end the whole run with an internal error.
  run(): void {
    let f = this.cb ?? (() => { return 5; });
    let g = (() => { return 1; }, () => { return 2; });
    let h = [(this.cb = () => { return 3; })];
    print(f, g, h);
  }
}
