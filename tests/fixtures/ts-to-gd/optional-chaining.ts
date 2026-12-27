export class OptionalChaining extends Node {
  target: OptionalChaining | null = null;
  hp: int = 3;
  list: int[] | null = null;
  stats: Dictionary<string, Dictionary<string, int>> = {};
  on_hit: ((damage: int) => int) | null = null;

  find(): OptionalChaining | null {
    return this.target;
  }

  hit(damage: int): OptionalChaining {
    this.hp -= damage;
    return this;
  }

  reads(k: string): void {
    let hp = this.target?.hp ?? 0;
    let far = this.target?.target?.hp ?? null;
    let first = this.list?.[0] ?? -1;
    let stat = this.stats[k]?.[k] ?? 0;
    let called = this.find()?.hit(1).hp ?? null;
    print(hp, far, first, stat, called);
  }

  statements(): void {
    this.target?.queue_free();
    this.find()?.target?.hit(this.hp);
    this.on_hit?.(2);
    if (this.target?.list) print('list');
    if (this.find()?.hp === 3) print('three');
  }

  async waits(): Promise<void> {
    await this.target?.waits();
  }
}
