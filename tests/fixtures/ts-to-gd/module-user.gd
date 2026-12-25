class_name ModuleUser
extends Node

const Stance = preload("res://module-combat.gd").Stance
const Combat = preload("res://module-combat.gd")
const Pose = preload("res://module-combat.gd").Stance
const _ModuleNumbers = preload("res://module-numbers.gd")

@export_range(0, Combat.MAX_HITS)
var hits: int = Combat.MAX_HITS
@export
var stance: Stance = Stance.LOW
var other: Combat.Stance = Combat.Stance.HIGH
var pose: Pose = Pose.LOW
var names: Dictionary[Stance, String] = {
	Stance.LOW: "low",
}

# Its own name is another function's.
func twice(n: int) -> int:
	return Combat.twice.call(n) + 1

func title() -> String:
	return "champ"

func label(hit, name: String) -> String:
	return hit.get("by") + name

func test():
	Combat.next_round()
	var before = Combat.rounds
	Combat.next_round()
	# A local hides an import, here and in GDScript.
	var is_even = 5
	var all = {
		"MAX_HITS": Combat.MAX_HITS,
		"twice": Combat.twice,
	}
	var matched = false
	match 3:
		Combat.MAX_HITS:
			matched = true
	return [[before, Combat.rounds, Combat.history], [self.twice(2), Combat.heal("abc"), _ModuleNumbers.START, is_even, Combat.leader], [[1, 2].map(Combat.twice), [3, 4].map(Combat.is_even)], [Combat.is_even(3), _ModuleNumbers.is_odd(3), Combat.is_even(4), all.get("MAX_HITS"), all.twice.call(4)], [matched, Combat.describe(self), await Combat.pause(self)]]
