export class Overloads extends RefCounted {
  healed: int = 0;

  /** From an amount. */
  constructor(amount: int);
  constructor(name: string, amount: int);
  constructor(first: unknown, amount: int = 0) {
    print(first, amount);
  }

  /** Heal by an amount. */
  heal(amount: int): void;
  // or by the name of a potion
  heal(potion: string): void;
  heal(by: unknown): void {
    this.healed += int(str(by).length());
  }
}
