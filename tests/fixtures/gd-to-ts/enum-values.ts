export namespace EnumValues {
  export const BASE = 3;
  export const FLAG_A: int = 1 << 2;
  export const FLAG_B: int = FLAG_A + 1;
  export const FLAG_C: int = FLAG_B + 1;
  export const NEGATIVE: int = -2;
  export const NEXT: int = -1;
  export const FROM_CONST: int = BASE;
  export const AFTER: int = FROM_CONST + 1;
  export enum Mask { ONE = 1 << 0, TWO = 1 << 1, BOTH = ONE | TWO, AFTER_BOTH = BOTH + 1 }
  export enum Noted {
    /** Doc of A. */
    /** more of A */
    A,
    // behind B
    B,
    // before C
    C = 10,
    D,
  }
}

export class EnumValues extends Node {
  f(value: int): int {
    switch (value) {
      case EnumValues.FLAG_A:
        return EnumValues.FLAG_B;
      case EnumValues.NEXT:
        return EnumValues.Noted.D;
    }
    return EnumValues.Mask.AFTER_BOTH;
  }
}
