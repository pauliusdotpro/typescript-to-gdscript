extends SceneTree
class Cap extends Logger:
	var errs: Array = []
	func _log_error(function, file, line, code, rationale, _n, error_type, _bt) -> void:
		errs.append(("W " if error_type == 1 else "E ") + (rationale if rationale != "" else code) + " @%s:%d" % [file.get_file(), line])
var cap := Cap.new()
func say(k, v = ""): print(k, " = ", v, ("" if cap.errs.is_empty() else "   !! " + str(cap.errs))); cap.errs.clear()

var log: Array = []
func f(v, tag): log.append(tag); return v

# ---- match experiments
const LIMIT = 2
enum K { A, B = 2 }
func m1(s):
	match s:
		1, 1.0: return "one"
		LIMIT, float(LIMIT): return "limit"
		K.A, float(K.A): return "A"
	return "none"
func m2(s):
	match s:
		_ when s == f(1, "c1"): return "one"
		_ when s == f(2, "c2"): return "two"
		_: return "def"
func m3(s):
	for _once in 1:
		match s:
			1:
				if log.is_empty(): break
				log.append("not reached")
			_: log.append("def")
	return "after"
func eqmix(a, b): return a == b

# ---- errors
class Boom:
	func deref(x): var y = x.foo; return "continued"
	func idx(a, i): var y = a[i]; return "continued"
	func div(a, b): var y = a / b; return "continued"
	func bad(a): a.nope(); return "continued"
	func typed(a) -> int: a.nope(); return 5
class Defer:
	var cb: Callable
	func _init(c): cb = c
	func _notification(w):
		if w == NOTIFICATION_PREDELETE: cb.call()
func d_ok(l):
	var _d = Defer.new(func(): l.append("disposed"))
	l.append("body")
	return l.size()
func d_order(l):
	var _a = Defer.new(func(): l.append("dispose a"))
	var _b = Defer.new(func(): l.append("dispose b"))
	l.append("body")
func d_block(l):
	for i in 2:
		var _a = Defer.new(func(): l.append("dispose %d" % i))
		l.append("body %d" % i)
	l.append("after loop")
func d_if(l):
	if true:
		var _a = Defer.new(func(): l.append("dispose"))
		l.append("body")
	l.append("after block")
func d_err(l, x):
	var _a = Defer.new(func(): l.append("dispose"))
	x.nope()
	l.append("not reached")
func d_ret(l):
	var _a = Defer.new(func(): l.append("dispose"))
	return f("ret", "evaluated")
func d_early(l, c):
	if c:
		var _a = Defer.new(func(): l.append("dispose"))
		if c: return "x"
	l.append("no")
	return "y"
func d_await(l):
	var _a = Defer.new(func(): l.append("dispose"))
	await process_frame
	l.append("resumed")

# ---- lambda recursion leak
class Tracked:
	static var alive := 0
	func _init(): alive += 1
	func _notification(w): if w == NOTIFICATION_PREDELETE: alive -= 1
func rec_box():
	var t = Tracked.new()
	var fact = [null]
	fact[0] = func(n): return (1 if n <= 1 else n * fact[0].call(n - 1)) if t else 0
	return fact[0].call(5)
func rec_self():
	var t = Tracked.new()
	var fact = func(n, me): return (1 if n <= 1 else n * me.call(n - 1, me)) if t else 0
	return fact.call(5, fact)
func _lift(n, t): return (1 if n <= 1 else n * _lift(n - 1, t)) if t else 0
func rec_lift():
	var t = Tracked.new()
	var asval = _lift.bind(t)
	return [_lift(5, t), asval.call(5)]

func do_while_flag():
	var i := 0
	var out := []
	var _first := true
	while _first or f(i < 5, "cond"):
		_first = false
		i += 1
		if i == 2: continue
		out.append(i)
	return out

static var sa := 1
static var sb := 0
static func _static_init(): sb = sa + 1

func _init(): process_frame.connect(go, CONNECT_ONE_SHOT)
func go():
	OS.add_logger(cap)
	say("m1", [m1(1), m1(1.0), m1(2), m1(2.0), m1(0.0), m1("x"), m1(null)])
	say("m2", [m2(2), log.duplicate()]); log.clear()
	say("m3", [m3(1), log.duplicate()]); log.clear()
	say("eq int str", eqmix(1, "a"))
	say("eq null int", eqmix(null, 1))
	say("eq vec int", eqmix(Vector2.ONE, 1))
	say("eq str sname", eqmix("a", &"a"))
	say("eq bool int", eqmix(true, 1))
	say("eq arr str", eqmix([1], "a"))
	say("eq obj int", eqmix(self, 1))
	var b := Boom.new()
	say("deref null", b.deref(null)); say("idx", b.idx([1], 5)); say("div0", b.div(1, 0)); say("bad", b.bad(null)); say("typed", b.typed(null))
	for m in ["d_ok", "d_order", "d_block", "d_if", "d_ret"]:
		var l := []
		var r = call(m, l)
		say(m, [r, l])
	var l := []
	var r = d_err(l, null); say("d_err", [r, l])
	l = []; r = d_early(l, true); say("d_early", [r, l])
	l = []; await d_await(l); say("d_await", l)
	say("rec_box", [rec_box(), "alive", Tracked.alive]); Tracked.alive = 0
	say("rec_self", [rec_self(), "alive", Tracked.alive]); Tracked.alive = 0
	say("rec_lift", [rec_lift(), "alive", Tracked.alive])
	log.clear(); say("do_while", [do_while_flag(), log.size()])
	say("static", sb)
	quit()
