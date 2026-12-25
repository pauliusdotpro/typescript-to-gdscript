// TypeScript calls any `-x` a number.
export class TestSignedValues extends Node2D {
  f(speed: float): Vector2 {
    let back = gd.ops.minus(this.position);
    let turned = gd.ops.minus(this.position.normalized());
    let plain = -speed;
    print(back.x, turned.x, plain);
    return gd.ops.minus(Vector2(1, 2));
  }
}
