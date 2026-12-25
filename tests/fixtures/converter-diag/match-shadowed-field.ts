export class MatchShadowedField extends Node {
  limit: int = 3;
  static shared: int = 4;
  config = { limit: 5 };

  parameter(limit: int, v: int): void {
    switch (v) {
      case this.limit:
        print('field');
      case limit:
        print('parameter');
    }
  }

  loop_variable(v: int): void {
    for (let limit of [1, 2]) {
      gd.match(v, [{ match: this.limit, do: () => print(limit) }]);
    }
  }

  // The root of a longer pattern is what the local takes over.
  nested(v: int): void {
    let config = 1;
    switch (v) {
      case this.config.limit:
        print(config);
    }
  }

  shadowed_static(shared: int, v: int): void {
    switch (v) {
      case MatchShadowedField.shared:
        print(shared);
    }
  }

  // Not in the scope of the case.
  fine(v: int): void {
    for (let limit of [1, 2]) print(limit);
    switch (v) {
      case this.limit:
        print('field');
    }
  }
}
