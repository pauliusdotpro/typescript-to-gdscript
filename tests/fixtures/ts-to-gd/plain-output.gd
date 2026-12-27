class_name PlainOutput
extends Node

var stats = {
	"hero": {},
}
static var count: int = 0

# The engine says what these are.
func kinds(node: Node, list: Array[int]) -> String:
	var same = node.name == "Player" or node.get_class() == node.name
	return "" + str(list.size()) + " " + str(node.name) + " " + str(node.get_child_count()) + " " + str(same)

# A `StringName` next to a text is compared and written as one.
func _get(property: StringName):
	if property == "magic":
		return property + "!"
	return null

# Every branch returns, and Godot sees it.
func ends(x: int) -> int:
	if x > 1:
		return 1
	else:
		return 2

# A type made of two is a dictionary as well.
func both(o) -> int:
	var _b = o.get("b")
	return _b if _b != null else o.get("a")

# A key that nothing else changes is read twice.
func members() -> void:
	var d = {
		"n": 1,
		"hero": {},
	}
	if d.get("n"):
		d["n"] = 1
	var _hero = self.stats.hero
	if not _hero.get("hp"):
		_hero["hp"] = 2
	var any = {
		"b": 1,
	}
	var _a = any.get("a")
	print(["none" if d.get("n") == null else d.get("n"), _a if _a != null else "none", any.b])

# The function takes itself, with a type.
func recursion(n: int) -> int:
	var fact_rec = func(x: int, fact_rec: Callable) -> int: return (1 if x < 2 else x * fact_rec.call(x - 1, fact_rec))
	var fact = fact_rec.bind(fact_rec)
	return fact.call(n)

# One that starts with the loop keeps its first round.
func first_round() -> Array[int]:
	var seen: Array[int] = []
	var i: Array[int] = [0]
	var f = func(): return i[0]
	i = [i[0]]
	while i[0] < 3:
		i[0] += 0
		seen.append(f.call())
		i = [i[0]]
		i[0] += 1
	return seen

# A `do` is a branch, and shares nothing.
func branches(x: int) -> int:
	var n = 0
	match x:
		1:
			n = 1
		2:
			n = 2
	return n

class Parent extends RefCounted:
	var title: String = ""

	func _init():
		self.title = "x"
		PlainOutput.count += 1

# The first one has to wait for the parent, the second one doesn't.
class Child extends Parent:
	var own: int
	var tag: String = "b"

	func _init():
		super()
		self.own = PlainOutput.count + 1
