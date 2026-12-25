export class LocalDeclarations extends Node {
  // A `const` is one in GDScript when its value is known while parsing.
  constants(n: int): void {
    const COUNT = 5;
    const HALF = COUNT * 0.5;
    const NAME = 'a' + "b";
    const TEXT = `plain`;
    const ON = !(COUNT > 3) || false;
    const PICK = ON ? 1 : 2;
    const RATIO: float = 3;
    const SMALL = -1.5e-3 as float;
    // Not known, or not sure to be.
    const doubled = n * 2;
    const label = `n${COUNT}`;
    const nothing = null;
    const made = Vector2(1, 2);
    const path: NodePath = NodePath('a');
    // A constant array is read-only in GDScript.
    const list = [1, 2];
    const table = { a: 1 };
    list.append(COUNT);
    print(HALF, NAME, TEXT, PICK, RATIO, SMALL, doubled, label, nothing, made, path, table);
  }

  // TypeScript's number stays fractional when a whole one is assigned later.
  // Nothing else is inferred: `0` may be an int or a float.
  fractions(delta: float): float {
    let time = 0.0;
    let step = -0.5;
    let scaled = 2 * 1.5;
    let count = 0;
    let part = delta * 2;
    let text = 'a';
    time = 3;
    for (let t = 0.0; t < 1; t += 0.25) time += t;
    print(step, scaled, count, part, text);
    return time / 2;
  }

  in_lambda(): Callable {
    const LIMIT = 3;
    return () => {
      const INNER = LIMIT;
      return INNER + LIMIT;
    };
  }
}
