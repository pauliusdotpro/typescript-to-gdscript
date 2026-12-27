// @godot-typings
type Shape = { pos: Vector2 };

export class LostCopies extends Node2D {
  home: Vector2 = Vector2(1, 2);
  trail: PackedVector2Array = PackedVector2Array();
  shape: Shape = { pos: Vector2(1, 2) };
  spots: Vector2[] = [Vector2(1, 2)];

  get_home(): Vector2 {
    return this.home;
  }
  get read_only(): Vector2 {
    return this.home;
  }
  get both(): Vector2 {
    return this.home;
  }
  set both(v: Vector2) {
    this.home = v;
  }

  other: Vector2 = gd.getset({
    value: Vector2(0, 0),
    get: () => this.home,
    set: null,
  });

  // Lost: a call, a getter, an array of the engine.
  written(line: Line2D, by_name: Dictionary<string, Vector2>): void {
    this.get_home().x = 5;
    this.get_transform().origin.x += 1;
    this.read_only.x++;
    this.other.x = 5;
    this.spots.front()!.x = 5;
    by_name.values()[0]!.x = 5;
    line.get_points().append(Vector2(1, 1));
    print(line.points.append(Vector2(1, 1)));
  }

  // Lost: a copy that nothing reads.
  copied(given: Vector2, line: Line2D): void {
    let p = this.position;
    p.x = 1;
    p.y = p.y + 1;
    given.x = 5;
    for (let spot of this.spots) spot.x = 5;
    const points = line.points;
    points.append(Vector2(1, 1));
  }

  // Written back by Godot, or meant as a copy.
  fine(given: Vector2, line: Line2D, by_name: Dictionary<string, Vector2>): Vector2 {
    this.position.x = 5;
    this.transform.origin.x += 1;
    this.both.x = 5;
    this.shape.pos.x = 5;
    this.spots[0]!.x = 5;
    by_name['a']!.x = 5;
    by_name.get('a')!.x = 5;
    this.spots.get(0)!.x += 5;
    this.trail.append(Vector2(1, 1));
    this.trail[0] = Vector2(1, 1);
    let p = this.position;
    p.x = 1;
    this.position = p;
    let v = this.home;
    v.y = 0;
    if (v.length() > 1) print('far');
    const points = line.points;
    points.append(Vector2(1, 1));
    line.points = points;
    let made = Vector2(1, 2);
    made.x = 5;
    given.x = 5;
    return given;
  }
}
