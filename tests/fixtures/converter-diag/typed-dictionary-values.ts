// @godot-typings
export class TypedDictionaryValues extends Node {
  d: Dictionary<string, int> = {};
  rows: Dictionary<string, int>[] = [];
  loose: TSOnly<Dictionary<string, int>> = {};
  sent = gd.signal<[d: Dictionary<string, int>]>();

  take(d: Dictionary<string, int>) {
    this.d = d;
  }

  pick(first: boolean): Dictionary<string, int> {
    return first ? { a: 1 } : {};
  }

  test(other: Node, data: unknown) {
    let plain = { a: 1 };
    this.d = plain;
    this.take(plain);
    this.take(this.rows[0]);
    this.take(data as Dictionary<string, int>);
    this.take(this.loose);
    this.sent.emit({ a: 1 });
    // The class behind an untyped variable is known to TypeScript only.
    let same = this.get_parent() as TypedDictionaryValues;
    same.take({ a: 1 });
    same.d = { a: 1 };

    // Fine: typed on the way, or vouched for.
    const typed: Dictionary<string, int> = { a: 1 };
    this.d = typed;
    this.d = this.d.duplicate();
    this.take({ a: 1 });
    this.take(data as any);
    this.sent.emit(typed);
    same.take(typed);
    this.loose = plain;
    let known: TypedDictionaryValues = same;
    known.take({ a: 1 });
    known.d = { a: 1 };
    let made = new TypedDictionaryValues();
    made.take({ a: 1 });
    // Godot knows the class of an autoload.
    Autoload.d = { a: 1 };
    Autoload.take({ a: 1 });
  }
}

declare const Autoload: TypedDictionaryValues;
