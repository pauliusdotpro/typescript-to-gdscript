// TypeScript calls any `-x` a number.
export class TestSignedValues extends Node2D {
  f(speed: float): Vector2 {
    let back = -this.position;
    let turned = -(this.position.normalized());
    let plain = -speed;
    print(back.x, turned.x, plain);
    return -Vector2(1, 2);
  }
}
