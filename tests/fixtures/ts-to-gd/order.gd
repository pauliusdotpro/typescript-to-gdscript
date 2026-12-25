class_name Order
extends Node

# Class-level GD `const` comes from the paired namespace block.
# `static` fields stay as `static var`; `readonly` (whether on its own
# or combined with `static`) is a TS-only contract and emits a plain
# `var` / `static var` on the GD side.

enum Enum1 { TEST }

enum Enum2 { TEST }

const CONST1 = 1

const CONST2 = 2

static var STATIC1 = 1
static var CONST_STATIC1 = 1
var field1 = 1
signal signal1

func func1():
	return 1

signal signal2
var field2 = 2
static var CONST_STATIC2 = 2
static var STATIC2 = 2

func func2():
	return 2
