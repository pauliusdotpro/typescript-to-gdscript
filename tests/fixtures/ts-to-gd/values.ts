type Hero = { name: string; hp?: int; tags: Record<string, int> };

export class Values extends Node {
  speed = 2.5;
  lives: int = 3;
  title: string | null = null;

  // JavaScript writes `2`, not `2.0`, and `null`, not `<null>`.
  text(hero: Hero, any_value: any) {
    print(`${this.lives} ${this.speed} ${this.title}`);
    print(`${hero.name} ${hero.hp} ${any_value} ${this.name}`);
    let line = 'lives ' + this.lives + ', speed ' + this.speed;
    line += 1;
    print(line, any_value + '!');
    print(String(this.speed), String(this.lives), str(this.speed), String(1.5));
  }

  // Godot stops at two values of different types.
  compared(mode: 'auto' | int, id: int | string, on: boolean, cell: Vector2) {
    print(mode === 'auto', mode !== 3, id === mode, id !== 'none');
    print(on === true, cell === Vector2.ZERO, this.title === null);
  }

  // JavaScript turns every key into text.
  keys(hero: Hero, n: number, i: int, names: Record<number, string>) {
    hero.tags[i] = 1;
    hero.tags[n] = 2;
    print(hero.tags[i], i in hero.tags, names[n], names[i], names[1.0]);
    hero.name = 'a';
    hero.hp = 1;
    hero.tags.first = 1;
    const typed: Dictionary<int, string> = { 1: 'one' };
    print(typed.has(i), typed.get(n));
    const list = [1, 2];
    print(list.has(n), list.has(i), { n\u0061me: 1 });
  }
}

export namespace Values {
  export class Inner extends RefCounted {
    speed = 2.5;
    text(): string {
      return `${this.speed}`;
    }
  }
}
