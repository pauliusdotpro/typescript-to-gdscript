export namespace Precedence {
  export class Box extends RefCounted {
    rect: Rect2 = Rect2(1, 2, 3, 4);
  }
}

export class Precedence extends Node {
  box = new Precedence.Box();

  grouped(pos: Vector2, flags: int, other: int, any): void {
    let member = gd.ops.sub(pos, this.box.rect.position);
    let bits: boolean = (flags & 1) === 1;
    let cast: int = gd.as(7.9 * 2, int);
    let negated: boolean = !(flags === 3);
    let sign_member = -this.box.rect.position.x;
    let product = 2 + this.box.rect.size.x * 2;
    let power: int = (2 ** 3) ** 2;
    let power_sign: int = -(flags ** 2);
    let literal_sign: int = (-2) ** 2;
    let power_right: int = flags ** -other;
    let bit_mix: int = flags | other & 3 ^ 1;
    let ternary_sum: int = flags ? 1 : 2 + other;
    let ternary_cast: int = gd.as(flags ? 1 : 2.5, int);
    let chained: unknown = other ? flags : flags ? other : 0;
    let tested: boolean = gd.is(flags, int) && !(gd.is(any, float));
    let minus_vector: Vector2 = gd.ops.minus(pos);
    print(member, bits, cast, negated, sign_member, product, power, power_sign);
    print(literal_sign, power_right, bit_mix, ternary_sum, ternary_cast);
    print(chained, tested, minus_vector);
  }

  contents(d): boolean {
    return "x" in d.a.b || !("y" in d.a.b);
  }

  sizes(d): int {
    return d.a.b ? 1 : 2 + d.a.b.size();
  }
}
