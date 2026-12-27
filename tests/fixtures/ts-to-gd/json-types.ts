type Item = { id: int; tags: string[]; weight: float };
type Save = {
  version: 2;
  hp: int;
  best?: int | null;
  items: Item[];
  spawn: [int, float, int];
  scores: Dictionary<string, int>;
  names: Record<int, string>;
  parent?: Save;
};
type Shape = { kind: 'circle'; r: float } | { kind: 'box'; r: int };

export class JsonTypes extends Node {
  hp: int = 0;

  // One function per type gives the numbers and arrays the types they have here.
  load(text: string): Save {
    return JSON.parse_string(text) as Save;
  }

  parts(raw: any, file: FileAccess) {
    raw = JSON.parse_string(file.get_as_text());
    const save = raw as Save | null;
    const ids = raw.ids as int[];
    const shape = raw['shape'] as Shape;
    this.hp = raw.hp as int; // the hint converts it
    print(save, ids, shape, raw.level as int, raw.name as string);
  }

  // Nothing here comes from JSON.
  other(d: Dictionary) {
    print(d.get('hp') as int, this.get_meta('ids') as int[]);
  }
}
