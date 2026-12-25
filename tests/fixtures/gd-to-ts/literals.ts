export namespace Literals {
  export const BLOCK = `
#include <x>
	#define A
	"quoted" \`tick\` \${x} \t tab
`;
}

export class Literals extends Node {
  strings(): Array<any> {
    let plain: string = "a\tb\u00e9\\n";
    let other_quotes: string = 'q"q' + "it's";
    let bell: string = "\u0007|😀";
    let raw: string = "C:\\new" + '\\d"';
    let line_break: string = `line one
  line two`;
    let joined: string = "one \
two";
    let raw_block: string = `a\\b
c`;
    return [plain, other_quotes, bell, raw, line_break, joined, raw_block];
  }

  names(): Array<any> {
    return [StringName("it's"), NodePath("A/B's"), StringName('q"q'), "#not a comment"];
  }

  numbers(): Array<any> {
    return [0xFF, 0b1010, 1_000, 1e3, 1.5e-3, .5, 5.0, 7, 9223372036854775807];
  }

  paths(): Array<any> {
    return [this.get_node("A"), this.get_node("A/B C"), this.get_node("%U"), this.get_node("%U"), this.get_node("A/B"), this.get_node("A/%U"), this.get_node("%U"), this.get_node("%U/Child").name];
  }
}
