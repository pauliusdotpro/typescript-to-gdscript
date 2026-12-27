export class EngineLists extends Line2D {
  make(): Line2D {
    return new Line2D();
  }

  with_origin(line: Line2D): Vector2 {
    line.points.append(Vector2(0, 0));
    return Vector2(1, 1);
  }

  // The engine hands out a copy, so the change is written back.
  changed(line: Line2D, shortcut: Shortcut, event: InputEvent) {
    line.points.append(Vector2(1, 2));
    line.points[0] = Vector2(3, 4);
    line.points[0]!.y += 5;
    this.points.remove_at(this.points.size() - 1);
    this.make().points.append(Vector2(1, 2));
    line.points.append(this.with_origin(line));
    shortcut.events.append(event);
    if (line.points.size() > 1) line.points.clear();
  }

  // Your own arrays are shared.
  trail: PackedVector2Array = PackedVector2Array();
  own() {
    this.trail.append(Vector2(1, 2));
    const points = this.points;
    points.append(Vector2(1, 2));
    this.points = points;
  }
}
