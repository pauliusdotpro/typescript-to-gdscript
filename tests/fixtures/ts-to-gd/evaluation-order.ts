// GDScript runs arguments before what is in front of the dot, and reads a field
// only when the operator or call around it runs. A variable keeps the order.
export class EvaluationOrder extends RefCounted {
  n: int = 1;
  log: int[] = [];
  pos: Vector2 = Vector2.ZERO;
  readonly step: int = 2;

  next(): int {
    this.n += 1;
    return this.n;
  }

  add(value: int): EvaluationOrder {
    this.log.append(value);
    return this;
  }

  reset(): void {
    this.log = [];
  }

  // Nothing here can tell the difference, so it stays as written.
  same(k: int): int {
    this.log.append(k + this.step);
    this.log[k] = this.step * k;
    this.pos.x += k * 0.5;
    this.n += k;
    this.add(k).add(this.n);
    print(this.n, this.log.size(), maxi(this.n, k));
    return this.n + this.log.size();
  }

  chain(): void {
    this.add(this.next()).add(this.next());
  }

  field_beside_a_call(): int {
    return this.n * 10 + this.next();
  }

  in_a_list(): int[] {
    return [this.n, this.next(), this.n];
  }

  target(): void {
    this.log[this.next()] = this.next();
    this.n += this.next();
    this.pos.x += this.next();
  }

  // The test runs again on every turn.
  loops(k: int): void {
    while (this.n + this.next() < 10) k += 1;
    if (k > 1) print(k);
    else if (this.n + this.next() > 3) print(this.n);
    for (let i = 0; this.n - this.next() < i; i++) {
      if (i === 2) continue;
      print(i);
    }
  }

  // No statement can stand in front of these.
  first: int = this.step + this.next() + this.n;
  with_default(k: int = this.n + this.next()): int {
    return k;
  }
}
