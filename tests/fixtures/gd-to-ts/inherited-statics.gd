class_name InheritedStatics extends InheritedStaticsBase

const LOCAL = 3

# An inner class reads the constants of the class around it.
class Helper extends RefCounted:
	const TWICE = LOCAL * 2
	func read() -> int:
		return LOCAL + TWICE + InheritedStatics.LOCAL

func f(state: State, part: Part, kind: Part.Kind) -> int:
	if state == State.RUN:
		return LIMIT + FIRST + shared + make()
	print(part, kind)
	return LOCAL
