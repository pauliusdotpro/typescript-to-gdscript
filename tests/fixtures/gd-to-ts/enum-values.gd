class_name EnumValues extends Node

const BASE = 3
enum { FLAG_A = 1 << 2, FLAG_B = FLAG_A + 1, FLAG_C, NEGATIVE = -2, NEXT }
enum { FROM_CONST = BASE, AFTER }
enum Mask { ONE = 1 << 0, TWO = 1 << 1, BOTH = ONE | TWO, AFTER_BOTH }
enum Noted {
	## Doc of A.
	A, ## more of A
	B, # behind B
	# before C
	C = 10,
	D,
}

func f(value: int) -> int:
	match value:
		FLAG_A:
			return FLAG_B
		NEXT:
			return Noted.D
	return Mask.AFTER_BOTH
