export class MyClass extends Node {
  run(): int {
    const ints = PackedInt32Array([1, 2, 3]);
    ints[0] = 10;
    ints[1] += 5;
    ints[2]++;
    let total = 0;
    for (let i = 0; i < ints.size(); i++) total += ints[i];

    const points = PackedVector2Array([Vector2(1, 2)]);
    points[0] = Vector2(3, 4);
    points[0].x = 5;
    let v = Vector2(1, 2);
    v[0] = points[0][0];
    const color = Color(1, 0, 0);
    color[1] = 1;
    const basis = Basis();
    basis[0] = Vector3(2, 0, 0);
    const names = PackedStringArray(["a"]);
    names[0] = names[0] + "b";
    const last = ints.size() - 1;
    print(total, " ", points[0], " ", v[0], " ", color.g, " ", basis[0][0], " ", names[0], " ", ints[last]);
    return total;
  }
}
