// An empty array and a zero vector are false in GDScript, true in TypeScript.
export class Conditions extends Node {
  at: Vector2 | null = null;
  path: Vector2[] | null = null;
  target: Node | null = null;

  test(count: int, names?: string[]): string {
    if (this.at) return 'at';
    if (!this.path) return 'no path';
    if (this.target && !names) return 'target';
    let text = names ? 'names' : 'none';
    while (count && !this.target) count -= 1;
    return this.at || this.target ? text : 'else';
  }
}
