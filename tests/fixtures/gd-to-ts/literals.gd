class_name Literals extends Node

const BLOCK = """
#include <x>
	#define A
	"quoted" `tick` ${x} \t tab
"""

func strings() -> Array:
	var plain := "a\tb\u00e9\\n"
	var other_quotes := 'q"q' + "it's"
	var bell := "\a|\U01F600"
	var raw := r"C:\new" + r'\d"'
	var line_break := "line one
  line two"
	var joined := "one \
two"
	var raw_block := r"""a\b
c"""
	return [plain, other_quotes, bell, raw, line_break, joined, raw_block]

func names() -> Array:
	return [&"it's", ^"A/B's", &'q"q', "#not a comment"]

func numbers() -> Array:
	return [0xFF, 0b1010, 1_000, 1e3, 1.5e-3, .5, 5., 007, 9223372036854775807]

func paths() -> Array:
	return [$A, $"A/B C", %U, %"U", $"A"/B, $A/%U, $%U, %"U"/Child.name]
