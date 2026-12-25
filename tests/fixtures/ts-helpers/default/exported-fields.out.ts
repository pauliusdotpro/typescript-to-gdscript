// The editor sets an `@export` before it is used; nothing else is as sure.
export class TestExportedFields extends Node {
  @exports
  target!: Node2D;
  @export_node_path("Node2D")
  path!: NodePath;
  @export_storage
  stored: Node2D | null = null;
  cached: Node2D | null = null;
  size!: Vector2;
  screen!: typeof this.target;

  _ready(): void {
    this.size = this.get_viewport().get_visible_rect().size;
    this.screen = this.target;
  }
}
