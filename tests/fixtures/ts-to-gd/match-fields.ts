export namespace MatchFields {
  export const TOP: int = 9;
  export class Config extends RefCounted {
    limit: int = 7;
    next: Config | null = null;
  }
}

export class MatchFields extends Node {
  static shared: int = 5;
  limit: int = 3;
  config: MatchFields.Config = new MatchFields.Config();

  get computed(): int {
    return 4;
  }

  // Godot takes a name or an attribute of a name as a pattern, no `self`.
  labels(v: int): string {
    switch (v) {
      case this.limit:
        return 'field';
      case this.computed:
        return 'accessor';
      case this.config.limit:
        return 'nested';
      case this.config.next!.limit:
        return 'deeper';
      case MatchFields.shared:
        return 'static';
      case MatchFields.TOP:
        return 'const';
    }
    return '';
  }

  // The local has another scope, so the field's name is free.
  other_scope(v: int): void {
    if (v > 1) {
      let limit = 1;
      print(limit);
    }
    gd.match(v, [
      { match: this.limit, do: () => print('field') },
      (x: any) => ({ match: x, when: x > this.limit, do: () => print(x) }),
    ]);
  }
}
