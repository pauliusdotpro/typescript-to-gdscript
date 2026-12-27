import type { Area } from '../feature.ts';

/** The part of the area of `operators-objects.ts` about members and calls. */
export const access: Area['features'] = {
  op_property_access: {
    name: 'Property access `a.b`, `a[b]`',
    cases: {
      dot: {
        run: `
let d = { a: 1, in: { list: [4, 5] } };
return [d.a, d.in.list[1], this.o().n, this.n, { x: 3 }.x, len('abc'.to_upper())];`,
        members: `
  n: int = 2;
  o(): $C {
    return this;
  }`,
      },
      bracket: {
        run: `
let d: Record<string, int> = { a: 1, 'b c': 2 }; let key = 'a'; let list = [[1, 2], [3]]; let i: int = 1;
return [d['a'], d[key], d['b' + ' c'], list[0]![i], list[i]![i - 1], this['n'], [7, 8][i], 'abc'[i]];`,
        members: '  n: int = 2;',
      },
      typed_values: {
        run: `
let list: float[] = [1, 2]; let d: Record<string, float> = { k: 3 }; let o: { x: float; in: { y: float } } = { x: 5, in: { y: 7 } }; let grid: int[][] = [[1, 2], [3, 4]]; let t: [int, string] = [6, 'a'];
grid[1]![0] = 9;
return [list[1]! / 2, d['k']! / 2, o.x / 2, o.in.y / 2, grid[1]![0], grid, t[0], t[1], this.make()[1], (await this.later()).x];`,
        members: `
  make(): int[] {
    return [4, 5];
  }
  async later(): Promise<{ x: int }> {
    return { x: 8 };
  }`,
        async: true,
      },
      shared_objects: {
        run: `
let o = { list: [1], in: { n: 1 } }; let list = o.list; let inner = o.in;
list.append(2); inner.n = 5; this.d['k'] = o; this.d['k']!.in.n += 1;
return [o, list, is_same(this.d['k'], o)];`,
        members: '  d: Record<string, any> = {};',
      },
      json: {
        run: `
let d = JSON.parse_string('{"list": [10, 20], "at": 1, "name": "x"}') as { list: int[]; at: int; name: string };
return [d.list[d.at], d.name, d['name'], d.list[1] === 20];`,
        js: false,
        expect: [20, 'x', 'x', true],
      },
      json_number_as_key: {
        run: `
let d = JSON.parse_string('{"id": 1}') as { id: int }; let names: Record<number, string> = { 1: 'one' };
return names[d.id] === 'one';`,
        js: false,
        expect: true,
      },
      missing_key: {
        run: `
let d: Record<string, int> = { a: 1 }; let o: { x?: { y: int } } = {};
return [d['z'], d.z == null, o.x == null, o['x'] == null];`,
      },
      missing_key_of_any: {
        run: `
let d: any = { a: 1 };
return d.b == null;`,
        status: 'fails',
        says: 'Invalid access to property or key',
        why: 'reading a missing key of a value typed `any` stops the function',
      },
      number_and_string_key: {
        run: `
let d: any = {};
d['1'] = 5; d[1] = 6;
return d.size();`,
        status: 'differs',
        gives: 2,
        doc: 'caveats: Number keys',
      },
      godot_names: {
        run: `
let d = { size: 1, keys: 2, get: 3, name: 4 };
d.size += 10; d.get = 5;
return [d.size, d.keys, d.get, d['name'], d];`,
      },
      dynamic_member: {
        run: `
let self_any: any = this; let key = 'n';
self_any[key] = 5;
return [self_any[key], self_any['n'], this.n];`,
        members: '  n: int = 2;',
      },
      dynamic_method: {
        run: `
let me: any = this;
return me['twice'](4);`,
        members: `
  twice(n: int): int {
    return n * 2;
  }`,
      },
      negative_index: {
        run: `
let list = [1, 2, 3]; let i: int = 0;
return [list[i - 1], 'abc'[i - 1]];`,
        gives: [3, 'c'],
        status: 'differs',
        doc: 'javascript-names: Arrays',
      },
      index_out_of_range: {
        run: `
let list = [1, 2, 3]; let i: int = 3;
return list[i] == null;`,
      },
      write_past_the_end: {
        run: `
let list = [1]; let i: int = 1;
list[i] = 2;
return list;`,
        status: 'fails',
        says: 'Invalid assignment of index',
        why: 'writing past the end of an array stops the function instead of making the array longer',
      },
      emoji: {
        run: `
let s = '😀b';
return [s[1] === 'b', s[0] === '😀'];`,
        gives: [true, true],
        status: 'differs',
        doc: 'javascript-names: Strings',
      },
      fraction_index: {
        run: `
let list = [1, 2, 3]; let mid: float = 1.5;
return list[mid] == null;`,
      },
    },
  },
  op_call: {
    name: 'Calls `f(a, b)`',
    cases: {
      kinds: {
        run: `
let add = (a: int, b: int = 10) => a + b; let make = (n: int) => () => n;
let table = { add: add }; let list = [add];
return [add(1, 2), add(1), make(3)(), ((x: int) => x * 2)(4), table.add(5, 5), table['add'](1, 1), list[0]!(2, 2), this.cb(6), this.pick()(7), $C.twice(8)];`,
        members: `
  cb: (n: int) => int = (n) => n + 1;
  pick(): (n: int) => int {
    return this.cb;
  }
  static twice(n: int): int {
    return n * 2;
  }`,
      },
      chain: {
        run: `
return this.add(1).add(2).add(3).list;`,
        members: `
  list: int[] = [];
  add(n: int): $C {
    this.list.append(n);
    return this;
  }`,
      },
      argument_order: {
        run: `
let r = this.join(this.t('a'), this.t(this.t('b') + 'c'), [this.t('d')], this.t('e'));
return [r, this.log];`,
        members: `
  log: string[] = [];
  t(n: string): string {
    this.log.append(n);
    return n;
  }
  join(a: string, b: string, c: string[], d: string): string {
    return a + b + c[0]! + d;
  }`,
      },
      recursion: {
        run: 'return this.fib(12);',
        members: `
  fib(n: int): int {
    return n < 2 ? n : this.fib(n - 1) + this.fib(n - 2);
  }`,
      },
      trailing_comma: { run: 'return maxi(1, maxi(2, 3,),);' },
      typed_places: {
        run: `
let half = (x: float) => x / 2; let i: int = 7; let first = (list: float[]) => list[0]! / 2;
return [half(3), half(i), this.half(5), this.cb(9), first([1]), this.opt(), this.opt(2), (await this.later(3)) / 2];`,
        members: `
  cb: (x: float) => float = (x) => x / 2;
  half(x: float): float {
    return x / 2;
  }
  opt(x: float = 1): float {
    return x / 4;
  }
  async later(x: float): Promise<float> {
    return x;
  }`,
        async: true,
      },
      fraction_into_int: {
        run: `
let x: float = 2.75;
return [this.same(x), this.whole()];`,
        members: `
  same(n: int): int {
    return n;
  }
  whole(): int {
    let x: float = 7.5;
    return x;
  }`,
        status: 'warned',
        says: 'may have a fraction',
        gives: [2, 7],
      },
      without_a_type: {
        run: `
let id = (x: any) => x;
return [this.five() / 2, id(3) / 2];`,
        members: `
  five() {
    return 5;
  }`,
      },
      argument_with_a_call_before: {
        run: `
this.log.append('x'); let r = this.me('a').me(this.me('b').name());
return [r === this, this.log];`,
        members: `
  log: string[] = [];
  me(n: string): $C {
    this.log.append(n);
    return this;
  }
  name(): string {
    return 'n';
  }`,
      },
      own_name_like_godot: {
        run: 'return [this.print(1), this.range(2), this.str(3), this.call_it()];',
        members: `
  print(n: int): int {
    return n;
  }
  range(n: int): int {
    return n * 2;
  }
  str(n: int): int {
    return n * 3;
  }
  call_it(): int {
    return this.str(4);
  }`,
      },
      null_function: {
        run: `
let f = this.f;
return f === null ? 'none' : f(1);`,
        members: '  f: ((n: int) => int) | null = null;',
      },
      any_typed: {
        run: `
let f: any = (n: int) => n;
return f(1);`,
        status: 'refused',
        by: 'godot',
        says: 'Function "f()" not found',
      },
      too_many_arguments: {
        run: `
let f = (n: int) => n;
return (f as (...all: any[]) => any)(1, 2);`,
        status: 'fails',
        says: 'argument',
        why: 'an argument too many stops the function, where JavaScript ignores it',
      },
      too_few_arguments: {
        run: `
let f = (a: int, b: any) => b == null;
return (f as (...all: any[]) => any)(1);`,
        status: 'fails',
        says: 'argument',
        why: 'a missing argument stops the function, where JavaScript passes `undefined`',
      },
    },
  },
};
