import { describe, it, expect, afterAll } from 'bun:test';
import {
  atom,
  infix,
  INFIX_LEVEL,
  opaque,
  Prec,
  prefix,
  ternary,
  type GdExpr,
} from '../../src/converter/ts-to-gd/precedence.ts';
import { GodotProject } from '../godot-project.ts';

const project = new GodotProject('precedence');

afterAll(() => project.remove());

/** An operation twice: as the module writes it, and with every group spelled out. */
interface Sample {
  built: GdExpr;
  full: string;
}

const leaf = (name: string): Sample => ({ built: atom(name), full: name });

type Operation = (...operands: Sample[]) => Sample;

const OPERATIONS: Array<{ arity: number; make: Operation }> = [
  // `is` takes a type on its right, so it has a case of its own below.
  ...Object.keys(INFIX_LEVEL)
    .filter((op) => op !== 'is')
    .map((op) => ({
      arity: 2,
      make: (l: Sample, r: Sample) => ({
        built: infix(op, l.built, r.built),
        full: `(${l.full} ${op} ${r.full})`,
      }),
    })),
  ...(
    [
      ['not ', Prec.Not],
      ['-', Prec.Sign],
      ['~', Prec.BitNot],
      ['await ', Prec.Await],
    ] as const
  ).map(([op, level]) => ({
    arity: 1,
    make: (e: Sample) => ({
      built: prefix(level, op, e.built),
      full: `(${op}${e.full})`,
    }),
  })),
  {
    arity: 1,
    make: (e: Sample) => ({
      built: infix('is', e.built, atom('int')),
      full: `(${e.full} is int)`,
    }),
  },
  {
    arity: 3,
    make: (c: Sample, a: Sample, b: Sample) => ({
      built: ternary(c.built, a.built, b.built),
      full: `(${a.full} if ${c.full} else ${b.full})`,
    }),
  },
];

/** Every operation as each operand of every other one, and once more around. */
function samples(): Sample[] {
  const names = ['a', 'b', 'c', 'd', 'e'];
  const out: Sample[] = [];
  for (const outer of OPERATIONS) {
    for (const inner of OPERATIONS) {
      for (let slot = 0; slot < outer.arity; slot++) {
        const free = names.map(leaf);
        const operands = Array.from({ length: outer.arity }, (_, i) =>
          i === slot
            ? inner.make(...free.splice(0, inner.arity))
            : free.shift()!,
        );
        const sample = outer.make(...operands);
        out.push(sample);
        // What a prefix operator at the end goes on taking shows only when
        // another operator follows.
        if (inner.arity === 1 && slot === outer.arity - 1 && outer.arity > 1) {
          for (const op of ['==', '**']) {
            out.push({
              built: infix(op, sample.built, atom('d')),
              full: `(${sample.full} ${op} d)`,
            });
          }
        }
      }
    }
  }
  return out;
}

/** Operands of different types: a wrong group is a different value or an error. */
const VALUES = [
  '[7, 3, 2, 5, 1]',
  '[1, 0, 3, 1, 2]',
  '[2, 3, 0, 1, 4]',
  '[true, false, true, false, true]',
  '[false, true, false, true, false]',
  '[false, false, 5, 0, 3]',
  '[1, [1, true], true, [false, [true]], 0]',
  '[true, 4, [4], 2, [[4], 6]]',
  '[0, [5], 1, [1], 2]',
];

/** `is` gives a `bool` Godot knows about, and these refuse one when parsing. */
const REFUSED = /^\((?:[-~]\(\w is int\)|\(\w is int\) is int)\)$/;

describe('GDScript precedence', () => {
  it('groups every pair of operators as Godot does', async () => {
    const all = samples().filter(({ full }) => !REFUSED.test(full));
    const args = 'a, b, c, d, e';
    // One script per sample: an expression Godot can't parse fails alone.
    all.forEach(({ built, full }, i) => {
      project.write(
        `s${i}.gd`,
        `static func built(${args}): return ${built.text}\n` +
          `static func full(${args}): return ${full}\n`,
      );
    });
    project.write(
      'main.gd',
      [
        'extends SceneTree',
        'func _init():',
        `\tfor i in ${all.length}:`,
        '\t\tvar script = load("res://s%d.gd" % i)',
        '\t\tif script == null or not script.can_instantiate():',
        '\t\t\tprint("BAD ", i)',
        '\t\t\tcontinue',
        `\t\tfor v in [${VALUES.join(', ')}]:`,
        '\t\t\tvar x = await script.callv("built", v)',
        '\t\t\tvar y = await script.callv("full", v)',
        '\t\t\tif var_to_str(x) != var_to_str(y): print("DIFF ", i, " ", v, " ", x, " ", y)',
        '\tprint("DONE")',
        '\tquit()',
      ].join('\n'),
    );
    const { stdout } = await project.run(
      ['--script', 'res://main.gd'],
      120_000,
    );
    const lines = stdout.split(/\r?\n/);
    expect(lines).toContain('DONE');
    const wrong = lines
      .map((line) => line.match(/^(?:DIFF|BAD) (\d+)/))
      .filter((m) => m !== null)
      .map((m) => {
        const { built, full } = all[Number(m[1])]!;
        return `${m.input}: ${built.text}   for   ${full}`;
      });
    expect(wrong).toEqual([]);
  }, 180_000);

  it('adds no parentheses GDScript does not need', () => {
    const [a, b, c] = ['a', 'b', 'c'].map(atom) as [GdExpr, GdExpr, GdExpr];
    const not = (e: GdExpr) => prefix(Prec.Not, 'not ', e);
    const text = (e: GdExpr) => e.text;
    expect(text(infix('+', infix('*', a, b), c))).toBe('a * b + c');
    expect(text(infix('-', infix('-', a, b), c))).toBe('a - b - c');
    expect(text(infix('==', a, not(b)))).toBe('a == not b');
    expect(text(infix('and', not(a), not(b)))).toBe('not a and not b');
    expect(text(ternary(a, b, ternary(b, a, c)))).toBe(
      'b if a else a if b else c',
    );
    expect(text(prefix(Prec.Await, 'await ', a))).toBe('await a');
  });

  it('groups where the next operator would be taken in', () => {
    const [a, b, c] = ['a', 'b', 'c'].map(atom) as [GdExpr, GdExpr, GdExpr];
    const not = (e: GdExpr) => prefix(Prec.Not, 'not ', e);
    const text = (e: GdExpr) => e.text;
    expect(text(infix('**', a, infix('**', b, c)))).toBe('a ** (b ** c)');
    expect(text(infix('==', not(a), b))).toBe('(not a) == b');
    expect(text(infix('==', infix('==', a, not(b)), c))).toBe(
      '(a == not b) == c',
    );
    expect(text(ternary(a, ternary(b, a, c), c))).toBe(
      '(a if b else c) if a else c',
    );
    expect(text(infix('+', opaque('func(): return a'), b))).toBe(
      '(func(): return a) + b',
    );
  });
});
