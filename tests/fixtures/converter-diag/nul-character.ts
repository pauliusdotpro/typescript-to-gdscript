export class NulCharacter extends Node {
  f(): void {
    print('a\0b', "\x00", `\u0000${1}\u{0}`, '\\0', "\u0001");
  }
}
