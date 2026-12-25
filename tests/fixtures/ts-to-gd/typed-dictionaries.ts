export namespace TypedDictionaries {
  export enum Kind {
    SWORD,
    BOW,
  }
  export const PRICES: Dictionary<string, int> = { sword: 10 };
}

export class TypedDictionaries extends RefCounted {
  @exports scores: Dictionary<string, int> = { ann: 1 };
  @exports scenes: Dictionary<TypedDictionaries.Kind, PackedScene> = {};
  unset!: Dictionary<StringName, float>;
  nodes: Dictionary<string, Node | null> = { none: null };
  // The constructor call spells the type of the field, too.
  cells = Dictionary<Vector2i, Node>();
  pairs = gd.dict<Vector2i, string>([[Vector2i.ONE, 'a']]);

  // GDScript has no nested typed collections.
  groups: Dictionary<string, int[]> = {};
  tables: Dictionary<string, Dictionary<string, int>> = {};
  rows: Dictionary<string, int>[] = [];

  // A type GDScript can't name, or that can't hold null, leaves it plain.
  mixed: Dictionary<string, unknown> = {};
  holes: Dictionary<string, int | null> = {};
  record: Record<string, int> = {};
  maybe?: Dictionary<string, int>;
  ts_only: TSOnly<Dictionary<string, int>> = {};

  watched: Dictionary<string, int> = gd.getset({
    value: {},
    get: null,
    set: (v) => {
      this.watched = v;
    },
  });

  set_scores(scores: Dictionary<string, int>, extra: Dictionary<string, int> = {}) {
    this.scores = scores.merged(extra);
  }

  fresh(): Dictionary<string, int> {
    return { bob: 2 };
  }

  test() {
    this.scores = { cid: 3 };
    this.set_scores(this.fresh());
    this.set_scores({ dan: 4 }, this.scores.duplicate());
    this.watched = this.scores;
    const made = this.fresh();
    this.scores = made;

    // Nothing gives this one its types, so the variable doesn't claim them.
    let plain = { eve: 5 };
    let copied: Dictionary<string, int> = plain;
    // `assign` converts.
    this.scores.assign(copied);

    // Whoever calls a lambda doesn't know its parameters.
    const sum = (d: Dictionary<string, int>): int => d.size();
    // A dictionary typed for floats makes one of a whole-number key.
    const weights: Dictionary<float, string> = { 1: 'a', [2.0]: 'b' };
    weights[3] = 'c';
    const found = [1.0, 2, 3.0].all((w) => weights.has(w));
    return [this.scores.is_typed(), this.cells.is_typed(), sum(plain), found];
  }
}
