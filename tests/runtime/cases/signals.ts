import type { CaseSource } from '../case.ts';

export const signalsAsync: Record<string, CaseSource> = {
  sg_basic: {
    run: `
let log: string[] = [];
this.hit.connect((a, b) => { log.append(b + str(a)); });
this.hit.emit(3, 'x');
return log;`,
    members: '  hit = gd.signal<[a: int, b: string]>();',
    js: false,
    expect: ['x3'],
  },
  sg_method: {
    run: `
this.hit.connect(this.on_hit); this.hit.emit(2); this.hit.disconnect(this.on_hit); this.hit.emit(5);
return this.n;`,
    members: `
  n: int = 0;
  hit = gd.signal<[int]>();
  on_hit(x: int): void {
    this.n += x;
  }`,
    js: false,
    expect: 2,
  },
  sg_bind: {
    run: `
this.hit.connect(this.on_hit.bind('b')); this.hit.emit(2);
return this.s;`,
    members: `
  s: string = '';
  hit = gd.signal<[int]>();
  on_hit(x: int, y: string): void {
    this.s = y + str(x);
  }`,
    js: false,
    expect: 'b2',
  },
  sg_oneshot: {
    run: `
this.hit.connect(this.on_hit, Object.CONNECT_ONE_SHOT); this.hit.emit(); this.hit.emit();
return this.n;`,
    members: `
  n: int = 0;
  hit = gd.signal();
  on_hit(): void {
    this.n += 1;
  }`,
    js: false,
    expect: 1,
  },
  sg_alias_tuple: {
    run: `
let got: int = 0; let box: int[] = [];
this.hit.connect((a) => { box.append(a); });
this.hit.emit(3);
return [box, (this.get_signal_list() as any)[0] != null];`,
    top: 'export type $C_Args = [amount: int];',
    members: '  hit = gd.signal<$C_Args>();',
    js: false,
    expect: [[3], true],
  },
  sg_arity: {
    run: `
this.hit.connect(() => {});
return 1;`,
    members: '  hit = gd.signal<[int]>();',
    reported: 'converter',
  },
  as_basic: {
    run: `
let a = await this.f(1); let b = await this.f(2);
return a + b;`,
    members: `
  async f(x: int): Promise<int> {
    return x * 10;
  }`,
    async: true,
    js: false,
    expect: 30,
  },
  as_signal: {
    run: `
this.later();
let v = await this.done;
return v;`,
    members: `
  done = gd.signal<[int]>();
  async later() {
    await (Engine.get_main_loop() as SceneTree).process_frame;
    this.done.emit(7);
  }`,
    async: true,
    js: false,
    expect: 7,
  },
  as_loop: {
    run: `
let r: int[] = [];
for (let i = 0; i < 4; i++) { if (i === 1) continue; r.append(await this.f(i)); }
return r;`,
    members: `
  async f(x: int): Promise<int> {
    await (Engine.get_main_loop() as SceneTree).process_frame;
    return x;
  }`,
    async: true,
    js: false,
    expect: [0, 2, 3],
  },
  as_unawaited_value: {
    run: `
let p = this.f(1);
return 1;`,
    members: `
  async f(x: int): Promise<int> {
    return x;
  }`,
    reported: 'converter',
  },
  as_then: {
    run: `
this.f(1).then((x) => x);
return 1;`,
    members: `
  async f(x: int): Promise<int> {
    return x;
  }`,
    reported: 'converter',
  },
  as_return_unawaited: {
    run: 'return await this.g();',
    members: `
  async f(): Promise<int> {
    return 1;
  }
  async g(): Promise<int> {
    return this.f();
  }`,
    async: true,
    reported: 'converter',
  },
  as_lambda: {
    run: `
let f = async (x: int) => { await (Engine.get_main_loop() as SceneTree).process_frame; return x + 1; };
return await f(1);`,
    async: true,
    js: false,
    expect: 2,
  },
  as_fire_forget: {
    run: `
let l = this.log; this.f(); l.append('after');
await (Engine.get_main_loop() as SceneTree).process_frame; await (Engine.get_main_loop() as SceneTree).process_frame;
return l;`,
    members: `
  log: string[] = [];
  async f() {
    this.log.append('start');
    await (Engine.get_main_loop() as SceneTree).process_frame;
    this.log.append('end');
  }`,
    async: true,
    js: false,
    expect: ['start', 'after', 'end'],
  },
  as_ternary: {
    run: `
let c = bool(0);
return c ? await this.f(1) : await this.f(2);`,
    members: `
  async f(x: int): Promise<int> {
    return x;
  }`,
    async: true,
    js: false,
    expect: 2,
  },
  as_short_circuit: {
    run: `
let a = bool(0) && await this.f('x'); let b = bool(1) && await this.f('y');
return [a, b, this.log];`,
    members: `
  log: string[] = [];
  async f(s: string): Promise<bool> {
    this.log.append(s);
    return true;
  }`,
    async: true,
  },
};

export const exportsOnready: Record<string, CaseSource> = {
  ex_prop: {
    run: `
let r: string[] = [];
for (let p of this.get_property_list()) { let q = p as any; if ((q.usage & 4) && (q.usage & 4096)) r.append(q.name + ':' + str(q.type) + ':' + q.hint_string); }
return r;`,
    base: 'Resource',
    members: `
  @exports speed: float = 2.0;
  @export_range(0, 100) hp: int = 5;
  @export_enum('a', 'b') kind: string = 'a';
  hidden: int = 0;`,
    js: false,
    expect: ['speed:3:', 'hp:2:0.0,100.0', 'kind:4:a,b'],
  },
  ex_onready: {
    run: `
let root = (Engine.get_main_loop() as SceneTree).root!;
let n = new $C(); let ch = new Node(); ch.name = StringName('Kid'); n.add_child(ch); root.add_child(n);
let r = [n.kid === ch, n.ready_n]; n.queue_free();
return r;`,
    base: 'Node',
    members: `
  @onready kid: Node = this.get_node('Kid')!;
  ready_n: int = 0;
  _ready() {
    if (this.kid !== null) this.ready_n = 1;
  }`,
    js: false,
    expect: [true, 1],
  },
  ex_multi_annot: {
    run: 'return this.t;',
    base: 'Resource',
    members: `
  @export_group('G')
  @export_multiline() t: string = 'x';`,
    js: false,
    expect: 'x',
  },
};
