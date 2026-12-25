export namespace TypedPlaces {
  export enum Mode {
    IDLE,
    RUN,
  }
}

type Wave = { count: int; interval: float; ids: int[] };

export class TypedPlaces extends RefCounted {
  // A float to start with: later whole numbers have to stay fractional.
  speed = 200.0;
  static zoom = 1.5;
  count = 3;

  // Nothing in a dictionary has a type hint, so the values bring theirs.
  waves: Wave[] = [{ count: 1, interval: 1, ids: [1, 2] }];
  rows: float[][] = [[1, 2]];
  drops: Dictionary<string, Dictionary<string, int>> = { slime: { gel: 1 } };
  hit = gd.signal<[amount: float, ids: int[]]>();

  half(value = 1.5) {
    return value / 2;
  }

  average(...values: float[]): float {
    return values[0]! / values.size();
  }

  places(scores: Dictionary<string, int>, on_done: (ids: int[]) => void) {
    const wave: Wave = { count: this.count, interval: this.count, ids: [] };
    wave.interval = -3;
    this.average(1, scores['a']!);
    this.hit.emit(3, [1]);
    on_done([1, 2]);
    const pick: Dictionary<string, int> = this.count > 1 ? { a: 1 } : {};
    let interval = this.waves[0]!.interval;
    interval = 5;
    return [wave, pick, interval];
  }

  // Every value of the enum returns, which GDScript doesn't see.
  name_of(mode: TypedPlaces.Mode): string {
    switch (mode) {
      case TypedPlaces.Mode.IDLE:
        return 'idle';
      case TypedPlaces.Mode.RUN:
        return 'run';
    }
  }

  scopes(scores: Dictionary<string, int>) {
    let sum: int = 0;
    for (let i = 0; i < 2; i++) sum += i;
    for (let i = 5; i < 7; i++) sum += i;
    for (const _ of range(2)) sum += 1;
    // Godot sees an untyped array here, and nothing else can be in it.
    for (const name of scores.keys()) print(name);
    const zero: int = 0;
    return zero !== 0 ? sum / zero : sum;
  }
}
