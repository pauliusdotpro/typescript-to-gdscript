import type { Random } from './random.ts';

/**
 * Classes that extend one another, whose fields and constructors can tell in
 * which order they run: a constructor calls methods the children override, a
 * field reads what a constructor has set, and most of it leaves a trace.
 *
 * What a method reads before it has a value is left out: that is `undefined`
 * in JavaScript and `0` in Godot, and a warning tells.
 */
export function writeHierarchy(random: Random): {
  classes: string;
  /** Statements that make objects and put them into the trace. */
  use: string;
} {
  const levels = 2 + random.below(3);
  const digit = () => random.below(9);
  const fields: string[] = [];
  const params: number[] = [];
  const classes: string[] = [];
  const extraAt = random.below(levels + 1);
  let traces = 0;
  /** False once a class takes none, as its children can't either. */
  let takesNumber = true;
  const note = (value: string) => `$C.H0.note('h${++traces}', ${value})`;

  for (let level = 0; level < levels; level++) {
    const own: string[] = [];
    const inherited = [...fields];
    const known = () =>
      random.pick(['1', String(digit()), ...inherited, ...own, '$C.H0.made']);
    const members: string[] = [];
    if (level === 0) {
      members.push(
        'static made: int = 0;',
        'static log: string[] = [];',
        'static note(name: string, n: int): int { $C.H0.log.append(name + str(n)); return n; }',
      );
    }
    for (let i = random.below(4); i > 0; i--) {
      const name = `f${level}${i}`;
      const value = random.pick([
        () => String(digit()),
        () => `${known()} * 2 + ${known()}`,
        () => note(known()),
        () => `new $C.Plain().n + ${digit()}`,
        () => `new $C.Made(${known()}).n`,
        () => `$C.H0.made + ${digit()}`,
        () => `(this as $C.H0).look(${digit()})`,
      ])();
      members.push(`${name}: int = ${value};`);
      own.push(`this.${name}`);
    }
    fields.push(...own);
    members.push(
      `list${level}: int[] = [${random.chance(0.5) ? digit() : known()}];`,
    );

    const hasConstructor = level === 0 || random.chance(0.6);
    const count = hasConstructor ? random.below(3) : params[level - 1]!;
    if (hasConstructor) {
      const names = Array.from({ length: count }, (_, i) => `p${i}`);
      const head = names.map((n) => `${n}: int = ${digit()}`).join(', ');
      const before =
        level > 0 && random.chance(0.4) ? `${note(String(digit()))}; ` : '';
      const args = Array.from(
        { length: random.below((params[level - 1] ?? 0) + 1) },
        () => random.pick([String(digit()), ...names, note(String(digit()))]),
      );
      const body = Array.from({ length: random.below(4) }, () =>
        random.pick([
          () => 'this.hook();',
          () => '{ const f = () => this.hook(); f(); }',
          () => '$C.H0.made += 1;',
          () => `${note(random.pick(['1', ...names]))};`,
          () => `this.list${level}.append(${digit()});`,
          () =>
            fields.length > 0
              ? `${random.pick(fields)} += ${random.pick(['2', ...names])};`
              : '',
        ])(),
      );
      members.push(
        `constructor(${head}) { ${before}super(${args.join(', ')}); ${body.join(' ')} }`,
      );
    }
    params.push(count);

    const writes = [...own, ...inherited].filter(() => random.chance(0.5));
    if (level === 0 || random.chance(0.6)) {
      members.push(
        `hook(): void { ${writes.map((f) => `${f} = ${digit()};`).join(' ')} ${note(String(digit()))}; }`,
      );
    }
    if (level === 0) {
      members.push(
        'look(n: int, by: int = 1): int { return n * 3 + by; }',
        'extra?(n: int): int;',
        'ask(): int { const f = this.extra; if (this.extra) return this.extra(4) + (f ? 1 : 0); return f == null ? -1 : -2; }',
      );
    } else if (takesNumber && random.chance(0.4)) {
      takesNumber = random.chance(0.5);
      members.push(
        takesNumber
          ? `look(n: int): int { return super.look(n) - ${digit()}; }`
          : `look(): int { return ${digit()}; }`,
      );
    }
    if (level > 0 && level === extraAt) {
      members.push(`extra(n: int): int { return n * ${digit()}; }`);
    }
    classes.push(
      `export class H${level} extends ${level === 0 ? 'RefCounted' : `$C.H${level - 1}`} {\n${members.join('\n')}\n}`,
    );
  }
  classes.push(
    'export class Plain extends RefCounted { n: int = 3; }',
    'export class Made extends RefCounted { n: int = 0; constructor(n: int) { super(); this.n = n; $C.H0.made += 1; } }',
  );

  const use = Array.from({ length: levels }, (_, level) => {
    const all = fields.filter((f) => Number(f[6]) <= level);
    const lists = Array.from({ length: level + 1 }, (_, i) => `this.list${i}`);
    const args = Array.from(
      { length: random.below(params[level]! + 1) },
      digit,
    );
    const read = [...all, ...lists].map((f) => f.replace('this', 'h'));
    return `{ const h = new $C.H${level}(${args.join(', ')}); $C.LOG.append([${[...read, '(h as $C.H0).look(5, 2)', 'h.ask()'].join(', ')}]); }`;
  });
  return {
    classes: classes.join('\n'),
    use: `${use.join('\n')}\n$C.LOG.append([$C.H0.made, $C.H0.log]);`,
  };
}
