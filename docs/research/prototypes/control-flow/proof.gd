extends SceneTree
# ---- shared runtime
class JsError extends RefCounted:
	var message := ""
	func _init(m := ""): message = m
class X:
	static var err = null
	static func take():
		var e = err
		err = null
		return e
class Gen extends RefCounted:
	signal _resume(sent)
	var value = null
	var done := false
	var closing := false
	var result = null
	var _fn: Callable
	var _state := 0
	func _init(fn: Callable): _fn = fn
	func _run():
		var r = await _fn.call(self)
		_fn = Callable()
		done = true
		value = null
		result = r
	func give(v) -> Signal:
		value = v
		return _resume
	func next(sent = null) -> bool:
		if done: return false
		if _state == 0:
			_state = 1
			_run()
		else: _resume.emit(sent)
		return not done
	func close() -> void:
		if done: return
		if _state == 0: done = true
		else:
			closing = true
			_resume.emit(null)
	func _iter_init(_a) -> bool: return next()
	func _iter_next(_a) -> bool: return next()
	func _iter_get(_a): return value
class Using extends RefCounted:
	var _items := []
	var _outer # keeps the enclosing block's list alive, so it is disposed after this one
	func _init(outer = null): _outer = outer
	func add(x):
		_items.append(x)
		return x
	func _notification(w: int) -> void:
		if w == NOTIFICATION_PREDELETE:
			while not _items.is_empty(): _items.pop_back().dispose()

# ---- do while
func do_while(l):
	var i := 0
	var _again := true
	while _again or _c(l, i):
		_again = false
		i += 1
		if i == 2: continue
		if i == 5: break
		l.append(i)
	return i
func _c(l, i): l.append("c"); return i < 9
# ---- labels
func label_continue(l):
	var i := 0
	while i < 3:
		var _jump := 0
		var j := 0
		while j < 3:
			if j == 1 and i == 1:
				_jump = 2 # continue outer
				break
			if i == 2:
				_jump = 1 # break outer
				break
			l.append([i, j])
			j += 1
		if _jump == 1: break
		if _jump == 2:
			i += 1
			continue
		l.append("end" + str(i))
		i += 1
	l.append("after")
func label_while_sw(l):
	var n := 0
	while true:
		n += 1
		match n:
			1: continue
			2: l.append("two")
			3: continue
			4: break
		l.append(n)
	l.append("out")
func label_block(l):
	for _a in 1:
		l.append(1)
		var _jump := 0
		for x in [1, 2]:
			if x == 2:
				_jump = 1
				break
			l.append("x" + str(x))
		if _jump == 1: break
		l.append("never")
	l.append("after")
# ---- switch
func sw_fall(l): # duplicated tails; an early break needs the one-pass loop
	for k in 5:
		for _switch in 1:
			match k:
				1:
					l.append("one")
					l.append("two")
					if l.size() > 6: break
					l.append("tail")
				2:
					l.append("two")
					if l.size() > 6: break
					l.append("tail")
				3:
					l.append("three")
				_:
					l.append("def")
					l.append("three")
		l.append("|")
func sw_lazy_cases(l):
	var c := func(v):
		l.append("c" + str(v))
		return v
	var _on = c.call(2)
	match _on:
		_ when _on == c.call(1): l.append("A")
		_ when _on == c.call(2): l.append("B")
		_ when _on == c.call(3): l.append("C")
		_: l.append("D")
func sw_float(l):
	for n in [1.0, 2.0, 2.5]:
		match n:
			1, 1.0: l.append("one")
			2, 2.0: l.append("two")
			_: l.append("other")
func sw_ret_break(l):
	var g := func(k: int, q: bool): # `if (q) break; rest` in tail position -> if/else
		match k:
			1:
				if q:
					pass
				else:
					return "r1"
			2:
				return "r2"
		return "end"
	l.append_array([g.call(1, true), g.call(1, false), g.call(2, true), g.call(3, true)])
func sw_break_continue(l):
	var i := 0
	while i < 4:
		var _jump := 0
		for _switch in 1:
			match i:
				0:
					if l.size() == 0: break
					l.append("no")
				1:
					_jump = 2
					break
				2:
					while true: break
					l.append("two")
		if _jump == 2:
			i += 1
			continue
		l.append(i)
		i += 1
# ---- nested functions: lifted to methods, captures appended
func _nested_fn_even(n: int) -> bool: return true if n == 0 else _nested_fn_odd(n - 1)
func _nested_fn_odd(n: int) -> bool: return false if n == 0 else _nested_fn_even(n - 1)
func _nested_fn_add2(n: int, base): return base if n == 0 else 1 + _nested_fn_add2(n - 1, base)
func nested_fn(l):
	l.append(_nested_fn_even(6))
	var base := 10
	var add = _nested_fn_add2.bind(base)
	l.append_array([add.call(3), [1, 2].map(add)])
func _nested_fn_mut_visit(n: int, count: Array):
	count[0] += 1
	if n > 0:
		_nested_fn_mut_visit(n - 1, count)
		_nested_fn_mut_visit(n - 1, count)
func nested_fn_mut(l):
	var count := [0]
	_nested_fn_mut_visit(3, count)
	l.append(count[0])
# ---- var
func var_hoist(l):
	var x
	var i
	var k
	l.append(x == null)
	if true: x = 3
	l.append(x)
	i = 0
	while i < 3: i += 1
	l.append(i)
	x = 4
	l.append(x)
	for k_ in [5, 6]: k = k_
	l.append(k)
# ---- generators
func gen_basic(l):
	var g := func(n) -> Gen: return Gen.new(func(_g: Gen):
		for i in n:
			l.append("p" + str(i))
			await _g.give(i)
			if _g.closing: return
		l.append("end"))
	for x in g.call(3): l.append(x)
	var _it = g.call(9)
	for x in _it:
		if x == 1: break
	_it.close()
func gen_finally(l):
	var g := func() -> Gen: return Gen.new(func(_g: Gen):
		for _try in 1:
			await _g.give(1)
			if _g.closing: break
			await _g.give(2)
			if _g.closing: break
		l.append("fin")
		if _g.closing: return)
	var _it = g.call()
	for x in _it:
		l.append(x)
		break
	_it.close()
	for x in g.call(): l.append(x)
func gen_deleg(l):
	var inner := func() -> Gen: return Gen.new(func(_g: Gen):
		await _g.give("a")
		if _g.closing: return
		await _g.give("b")
		if _g.closing: return
		return "r")
	var g := func() -> Gen: return Gen.new(func(_g: Gen):
		var _d = inner.call()
		for _v in _d:
			await _g.give(_v)
			if _g.closing:
				_d.close()
				return
		var r = _d.result
		l.append(r)
		for _v in ["c", "d"]:
			await _g.give(_v)
			if _g.closing: return)
	for x in g.call(): l.append(x)
func gen_send(l):
	var it := Gen.new(func(_g: Gen):
		var s := 0
		while true:
			var v = await _g.give(s)
			if _g.closing: return
			if v == null: return "done"
			s += v)
	for a in [null, 5, 6]:
		it.next(a)
		l.append(it.value)
	it.next(null)
	l.append_array([it.result, it.done])
func _walk(t) -> Gen: return Gen.new(func(_g: Gen):
	if not t: return
	for k in [0, 1, 2]:
		if k == 1:
			await _g.give(t.v)
			if _g.closing: return
		else:
			var _d := _walk(t.get("l" if k == 0 else "r"))
			for _v in _d:
				await _g.give(_v)
				if _g.closing:
					_d.close()
					return)
func gen_recursive(l):
	for x in _walk({"v": 2, "l": {"v": 1}, "r": {"v": 3}}): l.append(x)
# ---- exceptions: pending slot
func _f(n: int) -> int:
	if n < 0:
		X.err = JsError.new("neg")
		return 0
	return n
func _tn(n: int, l) -> String:
	for i in 3: # range loop, so `continue` needs no step
		var _how := 0
		var _ret
		for _try in 1:
			var _t := _f(n + i)
			if X.err != null: break
			l.append(_t)
			if i == 1:
				_how = 3
				break
			if n == 5:
				_how = 1
				_ret = "ret"
				break
		if X.err != null:
			var e = X.take()
			for _catch in 1:
				l.append(e.message)
				if n == -9:
					_how = 2
					break
		var _held = X.take()
		l.append("fin" + str(i))
		X.err = _held
		if X.err != null: return ""
		if _how == 1: return _ret
		if _how == 2: break
		if _how == 3: continue
		l.append("tail" + str(i))
	return "end"
func try_nested(l):
	for n in [0, -1, 5, -9]: l.append(_tn(n, l))
func _rethrow(l):
	for _try in 1:
		X.err = JsError.new("a")
		break
	if X.err != null:
		var e = X.take()
		for _catch in 1:
			X.err = JsError.new(e.message + "b")
			break
	var _held = X.take()
	l.append("fin")
	X.err = _held
	if X.err != null: return
func try_rethrow(l):
	for _try in 1:
		_rethrow(l)
		if X.err != null: break
		l.append("no")
	if X.err != null:
		var e = X.take()
		l.append(e.message)
func _fo(n, l):
	l.append("f" + str(n))
	if n == 2:
		X.err = JsError.new("two")
		return 0
	return n
func try_order(l):
	for _try in 1:
		var _a = _fo(1, l)
		if X.err != null: break
		var _b = _fo(2, l)
		if X.err != null: break
		var _d = _fo(3, l)
		if X.err != null: break
		l.append(_a + _b * _d)
	if X.err != null:
		X.take()
		l.append("caught")
	for _try in 1:
		var _a = _fo(1, l)
		if X.err != null: break
		var b = _a == 0
		if b:
			var _b = _fo(2, l)
			if X.err != null: break
			b = _b == 2
		l.append(b)
	if X.err != null:
		X.take()
		l.append("no")
func _override():
	for _try in 1:
		X.err = JsError.new("x")
		break
	X.take()
	return "fin wins"
func try_finally_override(l): l.append(_override())
# ---- using
class R:
	var n; var l
	func _init(n_, l_): n = n_; l = l_; l.append("open " + n)
	func dispose(): l.append("close " + n)
func _ub(q, l):
	var _using := Using.new()
	var a = _using.add(R.new("a", l))
	if q:
		var _using2 := Using.new(_using)
		var b = _using2.add(R.new("b", l))
		l.append("in " + b.n)
		return a.n
	var c = _using.add(R.new("c", l))
	return c.n
func using_basic(l):
	var _t1 = _ub(true, l) # hoisted: the arguments of push are evaluated first
	var _t2 = _ub(false, l)
	l.append_array([_t1, _t2])
# ---- static blocks
class S:
	static var sl := []
	static var a = 1
	static var b
	static func _static_init():
		sl.append(a)
		a = 5
		b = a + 1
		sl.append(b)
func static_order(l): l.append_array(S.sl); l.append_array([S.a, S.b])

func _init(): process_frame.connect(go, CONNECT_ONE_SHOT)
func go():
	for m in get_script().get_script_method_list():
		if m.name.begins_with("_") or m.name in ["go"]: continue
		var l := []
		var r = call(m.name, l)
		print(m.name, " ", JSON.stringify([r, l]))
	print("pending left: ", X.err)
	quit()
