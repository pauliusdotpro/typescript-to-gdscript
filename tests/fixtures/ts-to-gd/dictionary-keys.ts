type Price = { 1: int; 2: int };
type Named = { '1': int; b: int };

export namespace DictionaryKeys {
  export enum Kind {
    A,
    B,
  }
  export const COST: Dictionary<int, int> = { 1: 10, 2: 20 };
}

export class DictionaryKeys extends Node {
  levels: Dictionary<int, string> = { 1: 'one', 0x10: 'hex', [-1]: 'below', '3': 'three' };
  kinds: Dictionary<DictionaryKeys.Kind, string> = { [DictionaryKeys.Kind.A]: 'a' };
  ratio: Dictionary<float, string> = { 0.5: 'half' };

  // The type of a dictionary decides whether a number is a number key.
  number_keys(i: int): void {
    let record: Record<number, string> = { 1: 'a' };
    let price: Price = { 1: 5, 2: 6 };
    print(this.levels.get(1), this.levels.has(i), 1 in this.levels, record[1], record['1']);
    print(price[1], price['2'], DictionaryKeys.COST[1]!);
    this.levels[2] = 'two';
    record[i] = 'b';
    this.levels.erase(3);
  }

  string_keys(i: int): void {
    let record: Record<string, int> = { 1: 5, '2': 6, a: 7 };
    let named: Named = { 1: 5, b: 6 };
    record[3] = 8;
    record['3'] = 9;
    print(record[1], record['1'], record[str(i)], 1 in record, record.has(1), named[1], named['1']);
  }

  // No type to go by: keys as written.
  any_keys(): void {
    let d: Dictionary = { 1: 'a' };
    d['1'] = 'b';
    let own = { 1: 'a', '2': 'b', c: 'd' };
    print(d[1], d['1'], own[1], own['1'], own[2], own['2'], own.c);
  }

  patterns(value: any): void {
    gd.match(value, [{ match: { 1: 'a', '2': 'b', c: 1 }, do: () => print('hit') }]);
  }

  nested(): void {
    let rows: Record<string, Record<number, string>> = { a: { 1: 'x' } };
    let m = { a: { b: 1 } };
    print(rows['a']![1], m['a']['b'], m.a.b, m['a'].b);
  }
}
