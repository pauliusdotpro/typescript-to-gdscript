export class __CLASS__ extends Node {
  list: int[] = [];

  test() {
    // ❌ Error — an array is always true in TypeScript
    if (this.list) print('full');

    // ✅ OK
    if (!this.list.is_empty()) print('full');
  }
}
