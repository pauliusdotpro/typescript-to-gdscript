class_name ValueOperators
extends Node

var n: int = 0
var title = null
var list: Array[int] = [1, 2]
var stats = {}
var speed = null

func load_title() -> String:
	return "loaded"

func defaults(name: String, at) -> void:
	var title = self.title if self.title != null else "none"
	var _val = name if name else self.title
	var shown = _val if _val else "unnamed"
	var place = at if at != null else Vector2.ZERO
	var _load_title = self.load_title()
	var last = name if _load_title else _load_title
	print(title, shown, place, last)
	if self.title == null:
		self.title = self.load_title()
	if self.stats.get("a") == null:
		self.stats["a"] = 1
	if not self.stats.get("a"):
		self.stats["a"] = 2
	if self.n:
		self.n = 5
	self.speed = float(self.speed if self.speed != null else 2.0)

func assignments(a: int, b: int) -> int:
	b = 1
	a = b
	a = b
	if a > 1:
		print(a)
	var _a = a
	self.list[0] = _a
	self.n = _a
	var _a2 = a
	a = _a2 + 1
	b -= 1
	self.list[_a2] = b
	while true:
		a = self.n
		if not a != 0:
			break
		self.n = 0
	var i = 0
	var j = 3
	while i < j:
		print(i, j)
		i += 1
		j -= 1
	var add = func():
		self.n += 1
		return self.n
	var call = func(cb: Callable): cb.call()
	call.call(func(): self.n = 7)
	call.call(func(): self.n += 1)
	self.n += 1
	return add.call()

func bits(k: int, x: float) -> int:
	k = (k & 0xFFFFFFFF) >> 2
	return ((k & 0xFFFFFFFF) >> 1) + ((int(x) & 0xFFFFFFFF) >> 0)

func objects(x) -> bool:
	self.load_title()
	self.stats.erase("a")
	if typeof(x) == TYPE_INT or typeof(x) == TYPE_FLOAT or (typeof(x) == TYPE_STRING or typeof(x) == TYPE_STRING_NAME):
		return false
	print(("function" if typeof(x) == TYPE_CALLABLE else "boolean" if typeof(x) == TYPE_BOOL else "string" if typeof(x) == TYPE_STRING or typeof(x) == TYPE_STRING_NAME else "number" if typeof(x) == TYPE_INT or typeof(x) == TYPE_FLOAT else "object"))
	return not typeof(x) in [TYPE_INT, TYPE_FLOAT, TYPE_STRING, TYPE_STRING_NAME, TYPE_BOOL, TYPE_CALLABLE] and x != null
