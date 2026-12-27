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
    if (!this.list.is_empty()) return 1;
    if (this.list.is_empty()) return 2;
    if (!this.points.is_empty() && this.title) return 3;
    while (!this.stats.is_empty()) this.stats.clear();
    if (this.offset !== Vector2.ZERO) return 4;
    if (this.offset === Vector2.ZERO || this.area === Rect2()) return 5;
    if (this.path !== null && this.path !== Vector2.ZERO) return 6;
    if (this.path === null || this.path === Vector2.ZERO) return 7;
    if ((this.names !== null && !this.names.is_empty()) || this.title) return 8;
    if (maybe != null && maybe !== Vector2.ZERO) return 9;
    if (this.id.is_valid()) return 10;
    if (this.target && !this.title) return 11;
    if (!this.list.slice(1).is_empty()) return 12;
    let n = this.offset !== Vector2.ZERO ? 1 : 2;
    let both = bool(!this.list.is_empty() && this.offset !== Vector2.ZERO);
    if ((!this.list.is_empty())) return 13;
    if (this.stats['a'] == null || this.path === null) return 14;
    if (maybe != null) return 15;
    return both ? n : 0;
  }
}

