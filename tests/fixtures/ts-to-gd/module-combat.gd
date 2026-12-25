extends RefCounted

const _ModuleNumbers = preload("res://module-numbers.gd")

## Hits before a knockout.
const MAX_HITS = 3
const REACH: float = MAX_HITS * 1.5 + _ModuleNumbers.START
const HOME = Vector2(1, 2)
# A GDScript `const` array is read-only, so this is a variable.
static var history: Array[String] = []
static var rounds = 0
static var leader: ModuleUser = null
## How to stand.
enum Stance { HIGH, LOW }

## Whether it is even. The two modules import each other.
static func is_even(n: int) -> bool:
	return true if n == 0 else _ModuleNumbers.is_odd(n - 1)

static var twice = func(n: int) -> int: return n * 2

static func next_round() -> int:
	rounds += 1
	history.push_back(str(rounds))
	return rounds

## Heal by an amount, or by the name of a potion.
static func heal(by) -> int:
	return helper(int(str(by).length()))
# not less than MAX_HITS

static func helper(n: int) -> int:
	return twice.call(n) + MAX_HITS

static func pause(node: Node) -> int:
	await node.get_tree().process_frame
	return 5

static func describe(user: ModuleUser) -> String:
	return user.title() + str(HOME)
