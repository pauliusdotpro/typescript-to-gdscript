class_name Precedence
extends Node

var alive: bool = true
var hp: int = 5
var cb: Callable = func(): return 1

# GDScript's precedence differs from TypeScript's. Parentheses appear where
# it would group differently, and nowhere else.
func ternaries(a: bool, b: bool) -> void:
	var state = ("low" if self.hp < 10 else "ok") if self.alive else "dead"
	var bare = ("low" if self.hp < 10 else "ok") if self.alive else "dead"
	var chain = 1 if a else 2 if b else 3
	var condition = "some" if self.hp or b else "none"
	print(state, bare, chain, condition, (1 if b else 2) if a else 3)

func powers(x: int, y: int) -> void:
	print(float(x) ** (y ** 2), (float(x) ** y) ** 2, -(x ** 2), (-x) ** 2, float(x) ** -y)
	print(x * y ** 2, (x * y) ** 2, -x * y)

func comparisons(a: bool, b: bool, x: int, y: int, d: Dictionary[String, int]) -> void:
	print((not a) == b, a == not b, (a == not b) == b, not (a == b))
	print(x > y != (y > x), a == (x > y), (a == b) == (x > y))
	print(("k" in d) == true, not ("k" in d), not a and not b, not (a and b))
	print(x == y and a or b, (a or b) and x != y)

func types(node: Node, a: bool, x: int) -> void:
	print(node is Node2D == a, not (node is Node2D), not (node is Node2D) and a)
	print(x is int == a, (x as float) / 2, (x if a else 1) as float)
	print((node as Node2D).position, x + (1 if a else 2))

func bits(x: int, y: int) -> void:
	print((x & y) == 0, x & y | 1, x & (y | 1), x ^ y << 1, ~x & y, -(-x), --x)

func waiting() -> void:
	print((await self.later()) + 1, -(await self.later()), await self.later() * 2)
	print((await self.later()).to_string())

func later():
	await self.get_tree().process_frame
	return 1

func lambdas(a: bool) -> void:
	var f = (func(): return 1) if a else (func(): return 2)
	print((func(): return 1).call(), f.call(), ("a" + str(self.hp)).to_upper(), ("a" + str(self.hp)) + "b")

# The parentheses in the source stay, needed or not.
func own_parentheses(x: int, y: int) -> int:
	return (x * y) + (y) - (x + y)
