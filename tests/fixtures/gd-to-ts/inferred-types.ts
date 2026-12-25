export namespace InferredTypes {
  // `:=` fixes the type, so what is assigned later converts to it.
  export const RATIO: float = 1.5;
}

export class InferredTypes extends Node {
  speed: float = 5.0;
  count: int = 1 + 2;
  half: float = this.count / 2.0;
  title: string = "x";
  active: boolean = this.count > 1;
  origin: Vector2 = Vector2(1, 2);

  guarded: boolean = gd.getset({
    value: false,
    get: null,
    set: (value) => {
      this.guarded = value;
    },
  });

  fallback: float = this.active ? this.speed : 0.0;

  f(scale: float = 2.0, name_text: string = "n"): void {
    let whole: int = 10;
    whole = 7.9;
    let cast: int = gd.as(this.speed, int);
    let bits: int = ~whole & 3;
    let empty: Array<any> = [];
    let none: Dictionary = {};
    print(scale, name_text, whole, cast, bits, empty, none);
  }
}
