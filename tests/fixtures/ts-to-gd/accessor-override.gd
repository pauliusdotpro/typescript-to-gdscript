class_name AccessorOverride
extends RefCounted

# A property can't be overridden, the functions behind it can: the override
# reaches the field by its bare name too.

@abstract
class Base extends RefCounted:
	var speed: int = 1:
		get = get_speed, set = set_speed

	@abstract
	func get_speed() -> int

	func set_speed(v: int):
		speed = v

class Fast extends Base:
	func get_speed() -> int:
		return speed * 10

	func set_speed(speed_local: int):
		speed = speed_local + 1

func measure() -> int:
	var fast = AccessorOverride.Fast.new()
	fast.speed = 4
	return fast.speed
