class_name Merged
extends Node

# Multiple same-name `namespace Foo { ... }` blocks — TypeScript
# merges them natively via declaration merging, and the converter
# treats them as a single namespace whose members all lift into the
# paired `class Foo`.
#
# The enum is `Palette` and not `Color` because Godot rejects a member
# named after a builtin type ("cannot have the same name as a builtin
# type") and the converter does not yet catch that — see
# src/converter/AGENTS.md, "Edge Cases". Keeping the old name would make this fixture fail the
# Godot-validate test for a reason that has nothing to do with
# namespace merging.

const FIRST = 1

enum Palette { RED, BLUE }

# A second `namespace Merged { ... }` block: its members should also
# lift into `class Merged`.

const SECOND = 2

class Inner:
	const TAG = "inner"
	var value: int = 0

# A third pass — mixing another nested class + namespace. The nested
# `Inner` namespace merges with the one above would, if there were
# one; here it's only seen once.

var first: int = Merged.FIRST
var second: int = Merged.SECOND
var color: Palette = Merged.Palette.RED

func pick():
	return self.FIRST + self.SECOND
