extends RefCounted

const _SelfConstantScript = preload("res://self-constant.gd")

# An anonymous class has no name in GDScript. Where `self` and the bare name
# mean something else, it goes through a constant for its own script.

class Inner extends RefCounted:
	func read() -> int:
		return _SelfConstantScript.count

static var count: int = 5

static func shadowed(count2: int) -> int:
	return count + count2

static func after_a_loop() -> int:
	var count2: int = 0
	while count2 < 2:
		pass
		count2 += 1
	return count

static func itself():
	return _SelfConstantScript.new()

static func plain() -> int:
	return count

func instance() -> int:
	return self.count
