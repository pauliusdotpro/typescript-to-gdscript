// GDScript checks these when they run; `as` says so and is erased again.
export class TestImplicitCast extends Node {
  @onready
  sprite: Sprite2D = this.get_node("Missing");
  @onready
  untyped = this.get_node("Missing");
  @onready
  plain: Node = this.get_node("Missing");

  take(node: Node2D, amount: int): void {
    print(node, amount);
  }

  f(data: Dictionary, any_node: Node): void {
    let hp: int = data["hp"];
    let name_text: string = data["a"] || data["b"];
    let body: Node2D = any_node;
    let found: Sprite2D = this.get_node_or_null("Missing");
    let up: Node = this.get_parent();
    this.take(any_node, data["amount"]);
    let wrong: int = "text";
    print(hp, name_text, body, found, up, wrong);
  }

  pick(data: Dictionary): Resource {
    return data["resource"];
  }
}
