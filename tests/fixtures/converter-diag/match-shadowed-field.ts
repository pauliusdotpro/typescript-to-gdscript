export class MatchShadowedField extends Node {
  limit: int = 3;
  static shared: int = 4;
  config = { limit: 5 };

  loop_variable(v: int): void {
    for (let limit of [1, 2]) {
      gd.match(v, [{ match: this.limit, do: () => print(limit) }]);
    }
  }

  // The root of a longer pattern is what the local takes over.
  nested(v: string): void {
    let config = 1;
    gd.match(v, [{ match: this.config.limit, do: () => print(config) }]);
  }

  shadowed_static(shared: int, v: int): void {
    gd.match(v, [{ match: MatchShadowedField.shared, do: () => print(shared) }]);
  }

  // A `case` can compare with the field in a guard.
  in_a_switch(limit: int, v: int): void {
    switch (v) {
      case this.limit:
        print('field');
        break;
      case limit:
        print('parameter');
    }
  }

  // Not in the scope of the case.
  fine(v: int): void {
    for (let limit of [1, 2]) print(limit);
    gd.match(v, [{ match: this.limit, do: () => print('field') }]);
  }
}
