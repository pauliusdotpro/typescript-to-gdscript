extends Node

enum Mode { EASY, HARD }

class Config extends RefCounted:
	enum HARD { A, B }
	class Inner:
		const TYPE = "inner"
		static var VAL = 10
	var difficulty: int = 0

static var MAX_HEALTH = 100

func get_health():
	return self.MAX_HEALTH

func set_mode(m: Mode, c: Config):
	var mode: Mode = self.Mode.EASY

# `is` and `as` take a bare name only, not `self.Config`.
func is_config(value: RefCounted) -> bool:
	print(value as Config)
	return value is Config

# A coroutine keeps its return type, `void` included.
func wait() -> void:
	await self.get_tree().process_frame

# Anonymous class: no `class_name` to reference, and no `self` inside
# `static func` — class-level members resolve as bare identifiers.
static func max_health() -> int:
	return MAX_HEALTH
