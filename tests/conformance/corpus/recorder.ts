/**
 * What the assertions of a test become: `RecX` writes down what it is given.
 * One version for Godot, and one for JavaScript.
 */

/** For the type checker. */
export const RECORDER_TYPES = `declare class RecX extends RefCounted {
  static same(actual: any, expected: any): void;
  static not_same(actual: any, expected: any): void;
  static ok(value: any): void;
  static same_list(actual: any, expected: any): void;
  static throws(action: any): void;
  static fail(where: string): void;
  static value(name: string, value: any): void;
  static done(error?: any): void;
  /** Hides from TypeScript that a value is always the same. */
  static id(value: any): any;
}
`;

export const RECORDER_GD = `class_name RecX extends RefCounted

static var list: Array = []
static var errors: Array[String] = []
## The lines of \`run()\` in which they happened.
static var lines: Array[int] = []

static func same(actual: Variant, expected: Variant) -> void:
	list.append(["same", plain(actual), plain(expected), is_the_same(actual, expected)])

static func not_same(actual: Variant, expected: Variant) -> void:
	list.append(["not same", plain(actual), plain(expected), is_the_same(actual, expected)])

static func ok(value: Variant) -> void:
	list.append(["ok", plain(value)])

static func same_list(actual: Variant, expected: Variant) -> void:
	list.append(["list", plain(actual), plain(expected)])

static func throws(action: Variant) -> void:
	var before := errors.size()
	if action is Callable:
		await action.call()
	var threw := errors.size() > before or action is not Callable
	errors.resize(before)
	lines.resize(mini(before, lines.size()))
	list.append(["throws", threw])

static func fail(where: String) -> void:
	list.append(["fail", where])

static func value(name: String, value: Variant) -> void:
	list.append(["value", name, plain(value)])

static func done(error: Variant = null) -> void:
	list.append(["done", plain(error)])

static func id(value: Variant) -> Variant:
	return value

static func is_the_same(a: Variant, b: Variant) -> bool:
	if (a is int or a is float) and (b is int or b is float):
		if is_nan(a) or is_nan(b):
			return is_nan(a) and is_nan(b)
		return a == b and (a != 0 or is_negative_zero(a) == is_negative_zero(b))
	if (a is String or a is StringName) and (b is String or b is StringName):
		return String(a) == String(b)
	if typeof(a) != typeof(b):
		return false
	if a is Callable:
		return a == b
	return is_same(a, b)

## A key as JavaScript writes it. The digits of a large number are not compared.
static func name_of(key: Variant) -> String:
	if not (key is int or key is float):
		return str(key)
	if absf(key) >= 1e15:
		return "<large>"
	return str(int(key)) if key == floorf(key) else str(key)

static func is_negative_zero(x: Variant) -> bool:
	return x is float and x == 0 and 1.0 / x < 0

static func plain(value: Variant, depth := 0) -> Variant:
	if depth > 6:
		return "<deep>"
	match typeof(value):
		TYPE_NIL, TYPE_BOOL, TYPE_INT:
			return value
		TYPE_FLOAT:
			if is_nan(value):
				return "<NaN>"
			if is_inf(value):
				return "<Infinity>" if value > 0 else "<-Infinity>"
			return "<-0>" if is_negative_zero(value) else value
		TYPE_STRING, TYPE_STRING_NAME, TYPE_NODE_PATH:
			var codes := Array(String(value).to_utf32_buffer().to_int32_array())
			# JSON of Godot leaves some of these as they are.
			return "<codes %s>" % ",".join(codes.map(str)) if codes.any(func(c): return c < 32 or c == 127) else String(value)
		TYPE_CALLABLE:
			return "<function>"
		TYPE_DICTIONARY:
			var result := {}
			for key in value:
				result[name_of(key)] = plain(value[key], depth + 1)
			return result
		TYPE_OBJECT:
			if not is_instance_valid(value):
				return null
			if value is Script:
				return "<function>"
			if value.get_script() == null:
				return "<object>"
			var result := {}
			for property in value.get_property_list():
				if property.usage & PROPERTY_USAGE_SCRIPT_VARIABLE:
					result[property.name] = plain(value.get(property.name), depth + 1)
			return result
	if typeof(value) >= TYPE_ARRAY:
		var result := []
		for element in value:
			result.append(plain(element, depth + 1))
		return result
	return "<%s %s>" % [type_string(typeof(value)), value]
`;

/**
 * Runs in the same context as the test. The names of test262's own harness
 * write down the same as `RecX`, so that a test can run unchanged too.
 */
export const RECORDER_JS = `
class RefCounted {}
const RecX = (() => {
  const negative = (x) => x === 0 && 1 / x < 0;
  const nameOf = (key) => String(Number(key)) === key && Math.abs(Number(key)) >= 1e15 ? '<large>' : key;
  const plain = (value, depth = 0) => {
    if (depth > 6) return '<deep>';
    if (value === undefined || value === null) return null;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return '<' + value + '>';
      return negative(value) ? '<-0>' : value;
    }
    if (typeof value === 'string') {
      return /[\\x00-\\x1f\\x7f]/.test(value) ? '<codes ' + [...value].map((c) => c.codePointAt(0)) + '>' : value;
    }
    if (typeof value === 'bigint') return Number(value);
    if (typeof value === 'symbol') return '<symbol>';
    if (typeof value === 'function') return '<function>';
    if (typeof value !== 'object') return value;
    if (Array.isArray(value)) {
      if (value.length > 100000) return '<long>';
      return Array.from(value, (element) => plain(element, depth + 1));
    }
    const tag = Object.prototype.toString.call(value);
    if (tag !== '[object Object]') return '<object>';
    const result = {};
    for (const key of Object.keys(value)) result[nameOf(key)] = plain(value[key], depth + 1);
    // An accessor is a property of the object in Godot.
    for (let up = Object.getPrototypeOf(value); up && up !== Object.prototype; up = Object.getPrototypeOf(up)) {
      for (const [key, p] of Object.entries(Object.getOwnPropertyDescriptors(up))) {
        if ((p.get || p.set) && !(key in result)) result[key] = plain(value[key], depth + 1);
      }
    }
    return result;
  };
  // Godot has only null, so a test can't tell it from undefined.
  const isSame = (a, b) => Object.is(a ?? null, b ?? null);
  // As text: a test may change what arrays do.
  const { stringify } = JSON;
  let records = '';
  const add = (...record) => void (records += (records && ',') + stringify(record));
  let finish;
  const finished = new Promise((resolve) => (finish = resolve));
  const RecX = {
    records: () => \`[\${records}]\`, finished, finish,
    same: (a, b) => add('same', plain(a), plain(b), isSame(a, b)),
    not_same: (a, b) => add('not same', plain(a), plain(b), isSame(a, b)),
    ok: (x) => add('ok', plain(x)),
    same_list: (a, b) => add('list', plain(a), plain(b)),
    throws(action) {
      let threw = false;
      try { action(); } catch { threw = true; }
      add('throws', threw);
    },
    fail: (where) => add('fail', where),
    value: (name, x) => add('value', name, plain(x)),
    id: (x) => x,
    done(error) { add('done', plain(error)); finish(); },
  };
  return RecX;
})();
function Test262Error(message) {
  if (!(this instanceof Test262Error)) return new Test262Error(message);
  this.message = message || '';
}
const assert = (x) => RecX.ok(x);
assert.sameValue = RecX.same;
assert.notSameValue = RecX.not_same;
assert.compareArray = RecX.same_list;
assert.throws = (_, action) => RecX.throws(action);
const compareArray = (a, b) => a.length === b.length && Array.prototype.every.call(a, (x, i) => Object.is(x, b[i]));
const $DONE = RecX.done;
const asyncTest = (test) => void test().then(() => RecX.finish(), (e) => RecX.fail(String(e)) ?? RecX.finish());
`;

/** What the second pass writes in place of the JavaScript library. */
export const GODOT_NAMES_JS = `
const NAN = NaN, INF = Infinity, is_nan = isNaN, str = String;
const len = (x) => typeof x === 'string' ? [...x].length : Array.isArray(x) ? x.length : Object.keys(x).length;
for (const [name, value] of Object.entries({
  append(x) { this.push(x); },
  pop_back() { return this.pop() ?? null; },
  pop_front() { return this.shift() ?? null; },
  push_front(x) { this.unshift(x); },
})) Object.defineProperty(Array.prototype, name, { value, writable: true, configurable: true });
`;
