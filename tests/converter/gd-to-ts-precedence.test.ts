/**
 * Differential test of operator grouping: Godot evaluates random GDScript
 * expressions as written, and as GD→TS understood them. The converted
 * TypeScript is printed back with a parenthesis around every operation by the
 * small printer below, so neither side leans on the TS→GD converter.
 */
import { afterAll, describe, expect, it } from 'bun:test';
import { join } from 'path';
import * as ts from '../../src/typescript/index.ts';
import { convertGdToTs } from '../../src/converter/gd-to-ts/index.ts';
import { GodotClassRegistry } from '../../src/typings/godot-registry.ts';
import { GodotProject } from '../godot-project.ts';

const registry = GodotClassRegistry.fromJsonFile(
  join(import.meta.dir, '../../typings/godot-class-registry.json'),
);

const PARAMS = 'a, b, c, t, arr, d, s, v: Vector2, r: Rect2';
const ARGS =
  '[7, 3, 2, true, [1, 2, 3], {"a": {"b": 4}, "x": 1}, "x", Vector2(1, 2), Rect2(1, 2, 3, 4)]';

// ─── Random expressions ───────────────────────────────────────

/** mulberry32: the same expressions on every run. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function expressionSource(rand: () => number): string {
  const pick = (items: readonly string[]) =>
    items[Math.floor(rand() * items.length)]!;
  const numbers = [
    ...['a', 'b', 'c', '1', '2', '5', 'arr[1]', 'd.a.b', 'arr.size()'],
    ...['v.x', 'r.size.x', 'r.position.y', '-2', '-a', '~b', '- c'],
  ];
  const arithmetic = ['+', '-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>'];
  const comparisons = ['==', '!=', '<', '>', '<=', '>='];
  const operand = (depth: number): string => {
    const roll = rand();
    if (depth > 0 && roll < 0.15) return `(${sequence(depth - 1)})`;
    if (roll < 0.22) return pick(['not a', '!t', 'not t', 'not c']);
    return pick(numbers);
  };
  const sequence = (depth: number): string => {
    let text = operand(depth);
    const length = 1 + Math.floor(rand() * 4);
    for (let i = 0; i < length; i++) {
      const roll = rand();
      if (roll < 0.55) text += ` ${pick(arithmetic)} ${operand(depth)}`;
      else if (roll < 0.72) text += ` ${pick(comparisons)} ${operand(depth)}`;
      else if (roll < 0.84) {
        text += ` ${pick(['and', 'or', '&&', '||'])} ${operand(depth)}`;
      } else if (roll < 0.9) text += pick([' in arr', ' not in arr', ' in d']);
      else if (roll < 0.94) text += pick([' is int', ' is not int']);
      else if (roll < 0.97) text += pick([' as int', ' as float']);
      else text += ` if ${operand(depth)} else ${operand(depth)}`;
    }
    return text;
  };
  return sequence(2);
}

// ─── TypeScript → fully parenthesised GDScript ────────────────

const GD_OPERATORS: Record<string, string> = {
  '===': '==',
  '!==': '!=',
  '&&': 'and',
  '||': 'or',
};
const GD_OPS: Record<string, string> = {
  ...{ add: '+', sub: '-', mul: '*', div: '/', rem: '%', eq: '==', ne: '!=' },
  ...{ gt: '>', gte: '>=', lt: '<', lte: '<=' },
};

function print(node: ts.Expression): string {
  if (ts.isParenthesizedExpression(node)) return print(node.expression);
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.getText();
    return `(${print(node.left)} ${GD_OPERATORS[op] ?? op} ${print(node.right)})`;
  }
  if (ts.isPrefixUnaryExpression(node)) {
    const op = ts.tokenToString(node.operator)!;
    // A space, so the sign isn't read as part of a number.
    return `(${op === '!' ? 'not' : op} ${print(node.operand)})`;
  }
  if (ts.isConditionalExpression(node)) {
    return `(${print(node.whenTrue)} if ${print(node.condition)} else ${print(node.whenFalse)})`;
  }
  if (ts.isPropertyAccessExpression(node)) {
    return `${print(node.expression)}.${node.name.text}`;
  }
  if (ts.isElementAccessExpression(node)) {
    return `${print(node.expression)}[${print(node.argumentExpression)}]`;
  }
  if (ts.isCallExpression(node)) {
    const args = node.arguments.map(print);
    const callee = node.expression.getText();
    // Added around `and` / `or`, whose value is a bool in GDScript anyway.
    if (callee === 'bool') return args[0]!;
    if (callee === 'gd.is') return `(${args[0]} is ${args[1]})`;
    if (callee === 'gd.as') return `(${args[0]} as ${args[1]})`;
    if (callee === 'gd.ops.minus') return `(- ${args[0]})`;
    const operator = /^gd\.ops\.(\w+)$/.exec(callee)?.[1];
    if (operator) return `(${args[0]} ${GD_OPS[operator]} ${args[1]})`;
    return `${print(node.expression)}(${args.join(', ')})`;
  }
  if (ts.isIdentifier(node) || ts.isLiteralExpression(node)) {
    return node.getText();
  }
  throw new Error(`Unexpected ${ts.SyntaxKind[node.kind]}: ${node.getText()}`);
}

function asConverterReadsIt(source: string): string {
  const { code, diagnostics } = convertGdToTs({
    source: `extends RefCounted\nfunc f(${PARAMS}):\n\treturn ${source}\n`,
    filePath: 'precedence.gd',
    registry,
  });
  expect(diagnostics).toEqual([]);
  const { diagnostics: syntaxErrors } = ts
    .getTypeScript()
    .transpileModule(code, { reportDiagnostics: true });
  expect([source, syntaxErrors?.length ?? 0]).toEqual([source, 0]);
  const file = ts.parseSourceFile('a.ts', code);
  let returned: ts.Expression | undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isReturnStatement(node)) returned = node.expression;
    node.forEachChild(visit);
  };
  visit(file);
  return print(returned!);
}

// ─── Godot ────────────────────────────────────────────────────

const RUNNER = `extends SceneTree
func evaluate(expression: String) -> String:
	var script := GDScript.new()
	script.source_code = "extends RefCounted\\nfunc f(${PARAMS}):\\n\\treturn " + expression + "\\n"
	if script.reload() != OK:
		return "does not compile"
	return var_to_str(script.new().callv("f", ${ARGS}))
func _initialize() -> void:
	var pairs: Array = JSON.parse_string(FileAccess.get_file_as_string("res://pairs.json"))
	var results := []
	for pair in pairs:
		results.push_back([evaluate(pair[0]), evaluate(pair[1])])
	print("@@RESULT ", JSON.stringify(results))
	quit()
`;

describe('GD → TS operator precedence, against Godot', () => {
  const project = new GodotProject('gd-to-ts-precedence');
  afterAll(() => project.remove());

  it('groups random expressions as Godot does', async () => {
    const rand = random(20260101);
    const sources = [
      // What tree-sitter's own table gets wrong, always included.
      ...['a - r.size.x', 'a & 1 == 1', 'a * 2 as int', 'not a == b'],
      ...['a ** b ** c', '-a ** 2', '-2 ** 2', 'a ** -b ** c', '!a in arr'],
      ...['a | b & c ^ 1', 'a if t else b as float', '2 * v - v', '-v.x'],
      ...Array.from({ length: 1200 }, () => expressionSource(rand)),
    ];
    const pairs = sources.map((s) => [s, asConverterReadsIt(s)] as const);
    project.write('pairs.json', JSON.stringify(pairs));
    project.write('runner.gd', RUNNER);
    const { stdout } = await project.run(['--script', 'runner.gd'], 110_000);
    const json = /^@@RESULT (.*)$/m.exec(stdout)?.[1];
    expect(json).toBeDefined();
    const results = JSON.parse(json!) as Array<[string, string]>;

    const mismatches = results.flatMap(([original, converted], i) =>
      original === converted
        ? []
        : [{ source: pairs[i]![0], read: pairs[i]![1], original, converted }],
    );
    expect(mismatches).toEqual([]);
    // An expression both sides refuse proves little; most have to run.
    const evaluated = results.filter(
      ([value]) => value !== 'null' && value !== 'does not compile',
    );
    expect(evaluated.length).toBeGreaterThan(400);
  }, 120_000);
});
