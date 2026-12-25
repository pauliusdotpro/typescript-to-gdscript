@tool
export class HeaderTool extends Node2D {
  up(): Node {
    return this.get_parent();
  }
}
