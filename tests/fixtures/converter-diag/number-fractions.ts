// @godot-typings
type Save = { hp: int; at: float };

export class NumberFractions extends Node {
  hp: int = 5;
  speed: float = 2.5;
  hit = gd.signal<[amount: int]>();

  take(amount: int): void {
    this.hp -= amount;
  }

  // A fraction that an `int` drops.
  dropped(list: int[], part: number): int {
    this.hp -= 12.5;
    this.hp *= 1.5;
    this.take(this.speed);
    this.hit.emit(part);
    this.rpc('take', this.speed * 2);
    const save: Save = { hp: this.speed / 2, at: 1 };
    const later: (amount: float) => void = this.take;
    later(1.5);
    // Godot looks for 2 here, and finds it.
    print(save, list[part * 2], Vector2i(this.speed, 1), list.has(2.5));
    return this.hp * 0.5;
  }

  // Before a multiplication, the fraction is most of the result.
  cut(max: int): int {
    return this.hp / max * 100;
  }

  // None of these loses anything unsaid.
  fine(list: int[], n: float, names: Record<int, string>): int {
    this.hp -= int(12.5);
    this.hp /= 2;
    this.take(roundi(this.speed) + floor(n) + 2.0);
    this.take(this.hp / 2 + 1);
    const whole = 3.0;
    const typed: int[] = [1, 2];
    print(list[this.hp / 2], typed.has(int(n)), names[int(n)], whole / 2, this.hp / 2, n % 2, (n * 2) | 0);
    return max(this.hp, 3);
  }
}
