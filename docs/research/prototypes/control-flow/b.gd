extends SceneTree
func say(k, v = ""): print(k, " = ", v)
class Tracked:
	static var alive := 0
	func _init(): alive += 1
	func _notification(w): if w == NOTIFICATION_PREDELETE: alive -= 1

# ---------------- using
class Using:
	var items := []
	func add(x):
		if x != null: items.append(x)
		return x
	func _notification(w):
		if w == NOTIFICATION_PREDELETE:
			while items.size() > 0: items.pop_back().dispose()
class Res2:
	var n; var l
	func _init(name, log): n = name; l = log; l.append("open " + n)
	func dispose(): l.append("close " + n)
func u_order(l):
	var _u := Using.new()
	var a = _u.add(Res2.new("a", l))
	var b = _u.add(Res2.new("b", l))
	l.append("body")
	return a.n + b.n
func u_break(l):
	for i in 3:
		var _u := Using.new()
		var a = _u.add(Res2.new(str(i), l))
		if i == 0: continue
		if i == 1: break
	l.append("after")
func u_while(l):
	var i := 0
	while i < 2:
		i += 1
		var _u := Using.new()
		_u.add(Res2.new(str(i), l))
		if i == 1: continue
		break
	l.append("after")
func u_await(l):
	var _u := Using.new()
	var a = _u.add(Res2.new("a", l))
	await process_frame
	l.append("body")
	return 7
func u_nested(l):
	l.append("start")
	if true:
		var _u := Using.new()
		_u.add(Res2.new("x", l))
	l.append("mid")
	var other = 5
	return other

# ---------------- pending exception ABI
class JsError:
	var message := ""
	var name := "Error"
	func _init(m := ""): message = m
class X:
	static var err = null
	static func take():
		var e = err
		err = null
		return e
func thrower(n: int) -> int:
	if n < 0:
		X.err = JsError.new("neg")
		return 0
	return n * 2
func mid(n: int, l) -> int:
	l.append("mid")
	var t1 = thrower(n)
	if X.err != null: return 0
	var t2 = t1 + 1
	l.append("mid end")
	return t2
# try { r = mid(n); return r } catch (e) { l(e.message); return -1 } finally { l('fin') }
func t1(n, l):
	var _ret; var _how := 0
	for _try in 1:
		var r: int = mid(n, l)
		if X.err != null: break
		_ret = r; _how = 1
		break
	if X.err != null:
		var e = X.take()
		l.append(e.message)
		_ret = -1; _how = 1
	l.append("fin")
	if _how == 1: return _ret
	l.append("unreached")
# callback through engine map
func t2(l):
	for _try in 1:
		var r = [1, -1, 2].map(func(x):
			if X.err != null: return null
			l.append(x)
			var t = thrower(x)
			if X.err != null: return null
			return t)
		if X.err != null: break
		l.append(r)
	if X.err != null: l.append("caught " + X.take().message)
# async
signal sig
func athrow(n):
	await process_frame
	if n < 0:
		X.err = JsError.new("async neg")
		return null
	return n
func amid(n):
	var r = await athrow(n)
	if X.err != null: return null
	return r + 1
func t3(n, l):
	for _try in 1:
		var r = await amid(n)
		if X.err != null: break
		l.append(r)
	if X.err != null: l.append("caught " + X.take().message)
func t4(l):
	var c: Callable = amid
	var st = c.call(3)
	l.append(type_string(typeof(st)) + " " + str(st).get_slice("#", 0))
	var r = await st
	l.append(r)

# ---------------- generators
class Gen:
	signal _resume
	var _fn: Callable
	var value = null
	var done := false
	var _started := false
	func _init(fn): _fn = fn
	func _run():
		await _fn.call(self)
		done = true
	func next():
		if not _started:
			_started = true
			_run()
		elif not done: _resume.emit()
		return not done
	func _iter_init(_it): return next()
	func _iter_next(_it): return next()
	func _iter_get(_it): return value
func g_count(l, tr) -> Gen:
	return Gen.new(func(_g):
		var i := 0
		while true:
			l.append("p%d" % i)
			_g.value = i
			await _g._resume
			if tr == null: pass
			i += 1)
func g_two(l) -> Gen:
	return Gen.new(func(_g):
		for x in ["a", "b"]:
			_g.value = x
			await _g._resume
		l.append("end"))
func g_run(l, n):
	var tr = Tracked.new()
	for x in g_count(l, tr):
		l.append(x)
		if x >= n: break

class SM:
	var _s := 0; var value = null; var i := 0; var n: int
	func _init(n_): n = n_
	func next() -> bool:
		while true:
			match _s:
				0: i = 0; _s = 1
				1:
					if i >= n: _s = -1; return false
					value = i; _s = 2; return true
				2: i += 1; _s = 1
				_: return false
		return false
	func _iter_init(_it): return next()
	func _iter_next(_it): return next()
	func _iter_get(_it): return value
func gen_n(n) -> Gen:
	return Gen.new(func(_g):
		var i := 0
		while i < n:
			_g.value = i
			await _g._resume
			i += 1)
func eager(n):
	var _out := []
	var i := 0
	while i < n:
		_out.append(i)
		i += 1
	return _out

func plain(n: int) -> int: return n + 1
func chk(n: int) -> int:
	if n < 0:
		X.err = JsError.new("neg"); return 0
	return n + 1
func resarr(n: int):
	if n < 0: return [null, JsError.new("neg")]
	return [n + 1, null]
func bench(name, c: Callable):
	var best := 1 << 60
	for k in 5:
		var t := Time.get_ticks_usec(); c.call(); best = mini(best, Time.get_ticks_usec() - t)
	print("bench ", name, " ", best / 1000.0, " ms")

func b_plain(arr):
	for i in arr:
		var t = plain(i)
func b_check(arr):
	for i in arr:
		var t = chk(i)
		if X.err != null: break
func b_resarr(arr):
	for i in arr:
		var t = resarr(i)
		if t[1] != null: break
func b_co(arr):
	for x in gen_n(arr.size()): pass
func b_sm(arr):
	for x in SM.new(arr.size()): pass
func b_eager(arr):
	for x in eager(arr.size()): pass
func b_range(arr):
	for x in arr: pass
func b_m_int(arr):
	for i in arr:
		match i & 3:
			0: pass
			1: pass
			2: pass
			3: pass
func b_m_both(arr):
	for i in arr:
		match i & 3:
			0, 0.0: pass
			1, 1.0: pass
			2, 2.0: pass
			3, 3.0: pass
func b_if(arr):
	for i in arr:
		var _s = i & 3
		if _s == 0: pass
		elif _s == 1: pass
		elif _s == 2: pass
		elif _s == 3: pass
func b_when(arr):
	for i in arr:
		var _s = i & 3
		match _s:
			_ when _s == 0: pass
			_ when _s == 1: pass
			_ when _s == 2: pass
			_ when _s == 3: pass
func b_once(arr):
	for i in arr:
		for _once in 1:
			match i & 3:
				0: break
				1: break
				2: break
				3: break
func _init(): process_frame.connect(go, CONNECT_ONE_SHOT)
func go():
	for m in ["u_order", "u_break", "u_while", "u_nested", "t2"]:
		var l := []
		var r = call(m, l)
		say(m, [r, l])
	var l := []
	var r = await u_await(l); l.append("caller"); say("u_await", [r, l])
	await process_frame; say("u_await later", l)
	l = []; r = t1(1, l); say("t1 ok", [r, l])
	l = []; r = t1(-1, l); say("t1 throw", [r, l, X.err])
	l = []; await t3(1, l); await t3(-1, l); say("t3", [l, X.err])
	l = []; await t4(l); say("t4", l)
	l = []; g_run(l, 2); say("gen infinite", l); say("gen leak alive", Tracked.alive)
	await process_frame; say("gen leak alive later", Tracked.alive)
	l = []
	for a in g_two(l):
		for b in g_two(l): l.append(a + b)
	say("gen nested", l)
	var shared = g_two([])
	l = []
	for a in shared: l.append(a); break
	for a in shared: l.append(a)
	say("gen resumed after break", l)
	var N := 100000
	var arr := range(0, N)
	for b in ["b_plain", "b_check", "b_resarr", "b_co", "b_sm", "b_eager", "b_range", "b_m_int", "b_m_both", "b_if", "b_when", "b_once"]: bench(b, Callable(self, b).bind(arr))
	quit()
