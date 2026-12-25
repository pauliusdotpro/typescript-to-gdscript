// @godot-typings
type Saved = { scores: Dictionary<string, int>; ids: int[]; name: string };

export class JsonCollections extends RefCounted {
  scores: Dictionary<string, int> = {};
  ids: int[] = [];

  load_saved(): Saved {
    return JSON.parse_string('{}') as Saved;
  }

  take(ids: int[]) {
    this.ids = ids;
  }

  restore(saved: Saved) {
    // Whoever calls it may have made it, with the types of its members.
    this.scores = saved.scores;
    this.ids = saved.ids;
  }

  test() {
    // Godot's JSON parser gives no element types.
    const data = JSON.parse_string('{}') as Saved;
    this.scores = data.scores;
    this.take(data.ids);
    const list: Saved[] = JSON.parse_string('[]') as Saved[];
    this.take(this.load_saved().ids);
    const json = new JSON();
    json.parse('{}');
    this.ids = (json.data as Saved).ids;

    // Fine: converted on the way.
    this.scores.assign(data.scores);
    this.ids.assign(data.ids);
    this.restore({ scores: { a: 1 }, ids: [1], name: 'x' });
    // Saved with its types by `store_var`.
    this.scores = (bytes_to_var(PackedByteArray()) as Saved).scores;
    print(data.name, list);
  }
}
