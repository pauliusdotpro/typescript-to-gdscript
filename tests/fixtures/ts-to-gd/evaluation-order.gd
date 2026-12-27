# GDScript runs arguments before what is in front of the dot, and reads a field
# only when the operator or call around it runs. A variable keeps the order.
class_name EvaluationOrder
extends RefCounted

var n: int = 1
var log: Array[int] = []
var pos: Vector2 = Vector2.ZERO
var step: int = 2

func next() -> int:
	self.n += 1
	return self.n

func add(value: int) -> EvaluationOrder:
	self.log.append(value)
	return self

func reset() -> void:
	self.log = []

# Nothing here can tell the difference, so it stays as written.
func same(k: int) -> int:
	self.log.append(k + self.step)
	self.log[k] = self.step * k
	self.pos.x += k * 0.5
	self.n += k
	self.add(k).add(self.n)
	print(self.n, self.log.size(), maxi(self.n, k))
	return self.n + self.log.size()

func chain() -> void:
	var _add = self.add(self.next())
	_add.add(self.next())

func field_beside_a_call() -> int:
	return self.n * 10 + self.next()

func in_a_list() -> Array[int]:
	var _n = self.n
	return [_n, self.next(), self.n]

func target() -> void:
	var _next = self.next()
	self.log[_next] = self.next()
	var _n = self.n
	self.n = _n + self.next()
	self.pos.x += self.next()

# The test runs again on every turn.
func loops(k: int) -> void:
	while true:
		var _n = self.n
		if not _n + self.next() < 10:
			break
		k += 1
	if k > 1:
		print(k)
	else:
		var _n2 = self.n
		if _n2 + self.next() > 3:
			print(self.n)
	var i = 0
	while true:
		var _n3 = self.n
		if not _n3 - self.next() < i:
			break
		if i == 2:
			i += 1
			continue
		print(i)
		i += 1

# No statement can stand in front of these.
var first: int = self.step + self.next() + self.n

func with_default(k: int = (func():
	var _n = self.n
	return _n + self.next()
	).call()) -> int:
	return k
