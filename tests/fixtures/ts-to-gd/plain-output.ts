// Where nothing can differ, the output has no extra code (`scripts/mutation-test.ts`).
type Stats = { n?: int; hero: { hp?: int } };

export class PlainOutput extends Node {
  stats: Stats = { hero: {} };
  static count: int = 0;

  // The engine says what these are.
  kinds(node: Node, list: int[]): string {
    const same = node.name === 'Player' || node.get_class() === node.name;
    return `${list.size()} ${node.name} ${node.get_child_count()} ${same}`;
  }

  // A `StringName` next to a text is compared and written as one.
  _get(property: StringName): unknown {
    if (property === 'magic') return property + '!';
    return null;
  }

  // Every branch returns, and Godot sees it.
  ends(x: int): int {
    if (x > 1) return 1;
    else return 2;
  }

  // A type made of two is a dictionary as well.
  both(o: { a: int } & { b?: int }): int {
    return o.b ?? o.a;
  }

  // A key that nothing else changes is read twice.
  members(): void {
    const d: Stats = { n: 1, hero: {} };
    d.n &&= 1;
    this.stats.hero.hp ||= 2;
    const any: any = { b: 1 };
    print([d.n == null ? 'none' : d.n, any.a ?? 'none', any.b]);
  }

  // The function takes itself, with a type.
  recursion(n: int): int {
    const fact = (x: int): int => (x < 2 ? 1 : x * fact(x - 1));
    return fact(n);
  }

  // One that starts with the loop keeps its first round.
  first_round(): int[] {
    const seen: int[] = [];
    for (let i: int = 0, f = () => i; i < 3; i++) {
      i += 0;
      seen.append(f());
    }
    return seen;
  }

  // A `do` is a branch, and shares nothing.
  branches(x: int): int {
    let n = 0;
    gd.match(x, [
      { match: 1, do: () => { n = 1; } },
      { match: 2, do() { n = 2; } },
    ]);
    return n;
  }
}

export namespace PlainOutput {
  export class Parent extends RefCounted {
    title: string = '';

    constructor() {
      super();
      this.title = 'x';
      PlainOutput.count += 1;
    }
  }

  // The first one has to wait for the parent, the second one doesn't.
  export class Child extends Parent {
    own: int = PlainOutput.count + 1;
    tag: string = 'b';
  }
}
