class_name LocalDeclarations
extends Node

# A `const` is one in GDScript when its value is known while parsing.
func constants(n: int) -> void:
	const COUNT = 5
	const HALF = COUNT * 0.5
	const NAME = "a" + "b"
	const TEXT = "plain"
	const ON = not (COUNT > 3) or false
	const PICK = 1 if ON else 2
	const RATIO: float = 3
	const SMALL = -1.5e-3
	# Not known, or not sure to be.
	var doubled = n * 2
	var label = "n" + str(COUNT)
	var nothing = null
	var made = Vector2(1, 2)
	var path: NodePath = NodePath("a")
	# A constant array is read-only in GDScript.
	var list = [1, 2]
	var table = {
		"a": 1,
	}
	list.append(COUNT)
	print(HALF, NAME, TEXT, PICK, RATIO, SMALL, doubled, label, nothing, made, path, table)

# TypeScript's number stays fractional when a whole one is assigned later.
# Nothing else is inferred: `0` may be an int or a float.
func fractions(delta: float) -> float:
	var time: float = 0.0
	var step: float = -0.5
	var scaled: float = 2 * 1.5
	var count = 0
	var part = delta * 2
	var text = "a"
	time = 3
	var t: float = 0.0
	while t < 1:
		time += t
		t += 0.25
	print(step, scaled, count, part, text)
	return time / 2

func in_lambda() -> Callable:
	const LIMIT = 3
	return func():
		const INNER = LIMIT
		return INNER + LIMIT
