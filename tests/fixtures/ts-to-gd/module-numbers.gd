extends RefCounted

const _ModuleCombat = preload("res://module-combat.gd")

const START = 10
# GDScript's own constants are constants, too.
const FULL_TURN = PI * 2

static func is_odd(n: int) -> bool:
	return false if n == 0 else _ModuleCombat.is_even(n - 1)
