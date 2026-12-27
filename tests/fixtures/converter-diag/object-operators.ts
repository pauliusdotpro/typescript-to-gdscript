// @godot-typings
export class ObjectOperators extends Node {
  hp?: int = 1;
  list: int[] = [1];

  run(x: unknown): boolean {
    delete this.hp;
    delete this.list[0];
    return typeof x === 'bigint';
  }
}
