// An empty array or dictionary and a zero vector are false in GDScript only.
export class Truthiness extends Node {
  list: int[] = [];
  points: PackedVector2Array = PackedVector2Array();
  stats: Dictionary<string, int> = {};
  path: Vector2 | null = null;
  offset: Vector2 = Vector2.ZERO;
  area: Rect2 = Rect2();
  names: string[] | null = null;
  title: string = '';
  target: Node | null = null;
  id: RID = RID();

  test(maybe?: Vector2): int {
    if (this.list) return 1;
    if (!this.list) return 2;
    if (this.points && this.title) return 3;
    while (this.stats) this.stats.clear();
    if (this.offset) return 4;
    if (!this.offset || !this.area) return 5;
    if (this.path) return 6;
    if (!this.path) return 7;
    if (this.names || this.title) return 8;
    if (maybe) return 9;
    if (this.id) return 10;
    if (this.target && !this.title) return 11;
    if (this.list.slice(1)) return 12;
    let n = this.offset ? 1 : 2;
    let both = bool(this.list && this.offset);
    if ((this.list)) return 13;
    if (this.stats['a'] === null || this.path === null) return 14;
    if (maybe !== null) return 15;
    return both ? n : 0;
  }
}
