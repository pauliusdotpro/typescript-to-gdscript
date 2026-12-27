import type { Area, FeatureCase } from '../feature.ts';

const refused = (
  says: string,
  source: Omit<FeatureCase, 'status' | 'says' | 'by'>,
): FeatureCase => ({
  js: false,
  ...source,
  status: 'refused',
  by: 'converter',
  says,
});

/** Code that Godot runs without a word, and that can't be what is meant. */
export const typesChecksEngine: Area = {
  title: 'Mistakes with values of the engine that nothing else reports',
  section: 'checks',
  features: {
    ty_check_changed_copy: {
      name: 'A change to a value that a method or getter gave is reported',
      note: 'Change the variable the value comes from, or assign the changed value back.',
      cases: {
        first_element: refused('Write `this.list[0]!` instead', {
          run: 'this.list.front()!.x = 5; return this.list[0]!.x;',
          members: 'list: Vector2[] = [Vector2(1, 1)];',
        }),
        values_of_a_dictionary: refused('gives a new array', {
          run: `
const d: Dictionary<string, Vector2> = { a: Vector2(1, 1) };
d.values()[0]!.x = 5;
return d['a']!.x;`,
        }),
        getter_of_getset: refused('has a getter and no setter', {
          run: 'this.pos.x = 5; return this.home.x;',
          members: `
home: Vector2 = Vector2(1, 1);
pos: Vector2 = gd.getset({ value: Vector2(0, 0), get: () => this.home, set: null });`,
        }),
        parameter: refused('Return the changed value', {
          run: 'const v = Vector2(1, 1); this.move(v); return v.x;',
          members: 'move(v: Vector2): void { v.x += 1; }',
        }),
        result_of_an_engine_method: refused('gives a copy', {
          run: `
const line = new Line2D();
line.get_points().append(Vector2(1, 1));
const n = line.points.size();
line.free();
return n;`,
        }),
      },
    },
    ty_check_assert: {
      name: 'An `assert` that does something is reported',
      note: 'A released game leaves out the whole line. Do it before, and assert the result.',
      cases: {
        own_method: {
          run: 'assert(this.load()); return this.n;',
          members: 'n: int = 0;\nload(): boolean { this.n = 5; return true; }',
          js: false,
          expect: 5,
          status: 'warned',
          says: 'leaves `assert` out of a released game',
          gives: 5,
        },
        connected_signal: {
          run: `
assert(this.hit.connect(() => { this.n = 5; }) === Error.OK);
this.hit.emit();
return this.n;`,
          members: 'n: int = 0;\nhit = gd.signal<[]>();',
          js: false,
          expect: 5,
          status: 'warned',
          says: 'leaves `assert` out of a released game',
          gives: 5,
        },
      },
    },
    ty_check_after_free: {
      name: 'A variable that is used after `free()` is reported',
      note: 'Free the object after its last use. `queue_free()` waits until the end of the frame.',
      cases: {
        property: refused('was freed above', {
          run: 'const n = new Node(); n.free(); return n.name;',
        }),
        later_in_the_block: refused('was freed above', {
          run: `
const n = new Node();
n.free();
const x: int = 1;
if (x > 0) return n.get_child_count();
return 0;`,
        }),
      },
    },
    ty_check_shared_names: {
      name: "JavaScript's use of a method that Godot has as well is reported",
      note: 'The name means the method of Godot.',
      cases: {
        find_with_a_callback: refused('list.find_custom(callback)', {
          run: 'const l: any[] = [1, 2]; return l.find((x: int) => x > 1);',
        }),
        found_index_as_a_condition: {
          run: "const l: string[] = ['a']; if (l.find('b')) return 1; return 0;",
          js: false,
          expect: 0,
          status: 'warned',
          says: 'which counts as true',
          gives: 1,
        },
        sort_with_a_callback: refused('`sort` takes no function', {
          run: 'const l: any = [2, 1]; l.sort((a: int, b: int) => a - b); return l;',
        }),
        method_with_a_default_as_callback: {
          run: 'const l: int[] = [1, 2, 3]; return l.map(this.scale);',
          members: 'scale(x: int, by: int = 2): int { return x * by; }',
          status: 'warned',
          says: '`by` keeps its default here',
          gives: [2, 4, 6],
        },
        size_without_a_call: refused('is the method itself', {
          run: 'const d: Dictionary<int, int> = { 1: 1 }; return d.size;',
        }),
        vector_as_json: {
          run: 'return JSON.stringify({ at: Vector2(1, 2) });',
          js: false,
          expect: '{"at":{"x":1,"y":2}}',
          status: 'warned',
          says: 'writes a `Vector2` as a text',
          gives: '{"at":"(1.0, 2.0)"}',
        },
        object_as_json: refused('writes only the number of an object', {
          run: 'const d: Dictionary<string, Node> = {}; return JSON.stringify(d);',
        }),
        callback_that_changes_the_list: refused('can crash Godot', {
          run: 'const l: int[] = [1]; l.map((x) => { l.append(x); return x; }); return l;',
        }),
        operator_as_a_statement: refused(
          '`gd.ops.add`, which changes nothing',
          {
            run: 'const v = Vector2(1, 1); gd.ops.add(v, v); return v.x;',
          },
        ),
        sign_of_a_text: refused('makes no number of a text', {
          run: "const s: string = '5'; return +s;",
        }),
      },
    },
  },
};
