import type { Area } from '../feature.ts';

const LOG = `
  log: string[] = [];
  t(x: string): string {
    this.log.append(x);
    return x;
  }`;

/** `open(name)` gives something that notes when it is disposed of. */
const OPEN = `${LOG}
  open(name: string): any {
    this.t('open ' + name);
    return { name, [Symbol.dispose]: () => this.t('close ' + name) };
  }`;

const OPEN_ASYNC = `${LOG}
  open(name: string): any {
    this.t('open ' + name);
    return { name, [Symbol.asyncDispose]: async () => this.t('close ' + name) };
  }`;

export const errors: Area = {
  title: 'Errors and clean-up',
  section: 'syntax',
  features: {
    st_throw: {
      name: '`throw`',
      note: 'Return `null` or an error value, and report with `push_error`.',
      cases: {
        error: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement',
          run: `
const x: int = 1;
if (x > 5) throw new Error('too much');
return x;`,
        },
        string: {
          status: 'refused',
          by: 'converter',
          says: 'ThrowStatement',
          run: `
if (this.off) throw 'broken';
return 1;`,
          members: '  off: boolean = false;',
        },
        in_a_lambda: {
          status: 'refused',
          by: 'converter',
          says: 'ThrowStatement',
          run: `
const f = (x: int) => {
  if (x > 5) {
    throw x;
  }
  return x;
};
return f(1);`,
        },
        as_the_whole_body: {
          status: 'refused',
          by: 'converter',
          says: 'ThrowStatement',
          run: 'return 1;',
          members: `
  todo(): int {
    throw 'not written yet';
  }`,
        },
      },
    },
    st_try_catch: {
      name: '`try`, `catch` and `finally`',
      note: 'An error in Godot can not be caught. Check the values before you use them.',
      cases: {
        error: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement',
          run: `
try {
  this.load_it('');
  return 'not here';
} catch (e) {
  return e instanceof Error ? e.message : 'other';
}`,
          members: `
  load_it(path: string): string {
    if (path === '') throw new Error('no path');
    return path;
  }`,
        },
        catch: {
          status: 'refused',
          by: 'converter',
          says: 'TryStatement',
          run: `
try {
  throw 'x';
} catch (e) {
  return e;
}`,
        },
        nothing_thrown: {
          status: 'refused',
          by: 'converter',
          says: 'TryStatement',
          run: `
let a: int = 0;
try {
  a = 1;
} catch (e) {
  a = 2;
}
return a;`,
        },
        finally: {
          status: 'refused',
          by: 'converter',
          says: 'TryStatement',
          run: `
this.f();
return this.log;`,
          members: `${LOG}
  f(): int {
    try {
      this.t('try');
      return 1;
    } finally {
      this.t('finally');
    }
  }`,
        },
        thrown_by_a_method: {
          status: 'refused',
          by: 'converter',
          says: 'TryStatement',
          run: `
try {
  this.f();
  this.t('not here');
} catch (e) {
  this.t('caught ' + e);
} finally {
  this.t('finally');
}
return this.log;`,
          members: `${LOG}
  f(): void {
    throw 'x';
  }`,
        },
        nested: {
          status: 'refused',
          by: 'converter',
          says: 'TryStatement',
          run: `
try {
  try {
    throw 'a';
  } catch (e) {
    throw e + 'b';
  } finally {
    this.t('inner');
  }
} catch (e) {
  this.t('outer ' + e);
}
return this.log;`,
          members: LOG,
        },
        error_of_the_language: {
          status: 'refused',
          by: 'converter',
          says: 'TryStatement',
          run: `
const nothing: any = null;
try {
  return nothing.x;
} catch (e) {
  return 'caught';
}`,
        },
      },
    },
    st_optional_catch_binding: {
      name: '`catch` without a name',
      note: 'There is no `catch` at all. Check the values before you use them.',
      test262: ['optional-catch-binding'],
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'TryStatement',
          run: `
try {
  throw 'x';
} catch {
  return 'caught';
}`,
        },
      },
    },
    st_runtime_error: {
      name: 'Error that the language throws, as in a call on `null`',
      note: 'Nothing can catch it, and a released game goes on with a wrong value or closes. Check with `!== null` or `is_instance_valid(node)` first.',
      cases: {
        method_of_a_missing_node: {
          status: 'fails',
          says: "Cannot call method 'get_child_count' on a null value",
          why: 'a call on `null` stops the function in the editor, and crashes a released game',
          js: false,
          expect: 'stopped',
          run: 'return this.find()!.get_child_count();',
          members: `
  find(): Node | null {
    return null;
  }`,
        },
        method_of_a_freed_node: {
          js: false,
          expect: 'stopped',
          run: `
const node = new Node();
node.free();
return node.get_child_count();`,
          status: 'refused',
          by: 'converter',
          says: 'was freed above, and using it here ends a released game. Free it',
        },
        method_of_a_parameter_that_is_null: {
          status: 'fails',
          says: "Cannot call method 'get_child_count' on a null value",
          why: 'a call on `null` stops the function in the editor, and crashes a released game',
          js: false,
          expect: 'stopped',
          run: 'return this.count(this.find()!);',
          members: `
  find(): Node | null {
    return null;
  }
  count(node: Node): int {
    return node.get_child_count();
  }`,
        },
        field_of_null: {
          status: 'fails',
          says: "Invalid access to property or key 'hp' on a base object of type 'Nil'",
          why: 'reading a property of `null` stops the function in the editor, and a released game goes on with `null`',
          js: false,
          expect: 'stopped',
          run: 'return this.find()!.hp;',
          members: `
  hp: int = 1;
  find(): $C | null {
    return null;
  }`,
        },
        property_of_null_in_any: {
          status: 'fails',
          says: "Invalid access to property or key 'x' on a base object of type 'Nil'",
          why: 'reading a property of `null` stops the function in the editor, and a released game goes on with `null`',
          js: false,
          expect: 'stopped',
          run: `
const o: any = null;
return o.x;`,
        },
        checked_before: {
          js: false,
          expect: [0, -1],
          run: `
const missing = this.find(), freed = new Node();
freed.free();
return [
  missing !== null ? missing.get_child_count() : 0,
  is_instance_valid(freed) ? freed.get_child_count() : -1,
];`,
          members: `
  find(): Node | null {
    return null;
  }`,
        },
      },
    },
    st_using: {
      name: '`using`',
      note: 'Use `const`, and free or close the value yourself.',
      test262: ['explicit-resource-management'],
      cases: {
        closed_in_reverse: {
          status: 'refused',
          by: 'converter',
          says: '`using` is not supported in GDScript',
          run: `
{
  using a = this.open('a');
  using b = this.open('b');
  this.t(a.name + b.name);
}
return this.log;`,
          members: OPEN,
        },
        closed_on_return: {
          status: 'refused',
          by: 'converter',
          says: '`using` is not supported in GDScript',
          run: `
this.f();
return this.log;`,
          members: `${OPEN}
  f(): string {
    using a = this.open('a');
    return a.name;
  }`,
        },
        nothing: {
          status: 'refused',
          by: 'converter',
          says: '`using` is not supported in GDScript',
          run: `
using a = null;
return a === null;`,
        },
        in_a_loop_head: {
          status: 'refused',
          by: 'converter',
          says: '`using` is not supported in GDScript',
          run: `
for (using a of [this.open('a'), this.open('b')]) this.t(a.name);
return this.log;`,
          members: OPEN,
        },
      },
    },
    st_await_using: {
      name: '`await using`',
      note: 'Use `const`, and `await` the closing yourself.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: '`using` is not supported in GDScript',
          async: true,
          run: `
{
  await using a = this.open('a');
  this.t(a.name);
}
return this.log;`,
          members: OPEN_ASYNC,
        },
        in_a_loop_head: {
          status: 'refused',
          by: 'converter',
          says: '`using` is not supported in GDScript',
          async: true,
          run: `
for (await using a of [this.open('a'), this.open('b')]) this.t(a.name);
return this.log;`,
          members: OPEN_ASYNC,
        },
      },
    },
  },
};
