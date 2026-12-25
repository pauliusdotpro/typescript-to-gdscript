// GDScript checks these when they run; `as` says so and is erased again.
export class TestImplicitCast extends Node {
  @onready
  sprite: Sprite2D = this.get_node("Missing") as Sprite2D;
  @onready
  untyped = this.get_node("Missing")!;
  @onready
  plain: Node = this.get_node("Missing")!;

  take(node: Node2D, amount: int): void {
    print(node, amount);
  }

  f(data: Dictionary, any_node: Node): void {
    let hp: int = data["hp"] as int;
    let name_text: string = (data["a"] || data["b"]) as string;
    let body: Node2D = any_node as Node2D;
    let found: Sprite2D | null = this.get_node_or_null("Missing") as Sprite2D | null;
    let up: Node | null = this.get_parent();
    this.take(any_node as Node2D, data["amount"] as number);
    let wrong: int = "text";
    print(hp, name_text, body, found, up, wrong);
  }

  pick(data: Dictionary): Resource {
    return data["resource"] as Resource;
  }
}
