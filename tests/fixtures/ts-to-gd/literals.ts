export class Literals extends Node {
  // Escapes both languages have stay as written, the others are respelled.
  escapes(): void {
    print('\b\f\n\r\t\v\\', "\b\f\n\r\t\v\\");
    print('it\'s "quoted"', "it\'s \"quoted\"", "it's", '\"');
    print('C:\\path\\', "C:\\path\\", '\\n', `C:\\path\\`);
    print('\x41\u00e9\u{41}\u{1F600}', '\uD83D\uDE00');
    // TypeScript drops the backslash of an escape it doesn't know. `\a` is a
    // bell in GDScript.
    print("\a\q", '\a\q', `\a\`\$`);
    print('one \
line');
  }

  templates(n: int): void {
    print(`a\n"${n}"\t\`b\` \x41`, `plain "text" \\`, `two
lines`);
  }

  // Godot refuses a direction character written out.
  direction(): string {
    return 'a‮b';
  }

  numbers(): void {
    print(0o17, 0xff, 0XFF, 0b101, 1_000, 1.50, .5, 1e3, 100.0);
    // Godot would cut these off at the largest int.
    print(9223372036854775807, 9223372036854775808, 0xffffffffffffffff);
  }

  casts(n: int, name: StringName, path: NodePath): void {
    print(String(n), String(1.5), String('a'), String(name), String(path));
  }
}
