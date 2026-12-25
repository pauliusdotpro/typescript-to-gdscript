class_name Precedence extends Node

class Box extends RefCounted:
	var rect := Rect2(1, 2, 3, 4)

var box := Box.new()

func grouped(pos: Vector2, flags: int, other: int, any) -> void:
	var member := pos - box.rect.position
	var bits := flags & 1 == 1
	var cast := 7.9 * 2 as int
	var negated := not flags == 3
	var sign_member := -box.rect.position.x
	var product := 2 + box.rect.size.x * 2
	var power := 2 ** 3 ** 2
	var power_sign := -flags ** 2
	var literal_sign := -2 ** 2
	var power_right := flags ** -other
	var bit_mix := flags | other & 3 ^ 1
	var ternary_sum := 1 if flags else 2 + other
	var ternary_cast := 1 if flags else 2.5 as int
	var chained: Variant = flags if other else other if flags else 0
	var tested := flags is int and not any is float
	var minus_vector := -pos
	print(member, bits, cast, negated, sign_member, product, power, power_sign)
	print(literal_sign, power_right, bit_mix, ternary_sum, ternary_cast)
	print(chained, tested, minus_vector)

func contents(d) -> bool:
	return "x" in d.a.b or not "y" in d.a.b

func sizes(d) -> int:
	return 1 if d.a.b else 2 + d.a.b.size()
