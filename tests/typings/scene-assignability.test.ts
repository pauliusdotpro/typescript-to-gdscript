import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import ts6 from 'typescript-6';
import { COMPILER_OPTIONS } from '../../src/browser/index.ts';
import * as ts from '../../src/typescript/index.ts';
import { generateTypings } from '../../src/typings/scenes.ts';
import { TestProject } from '../output/test-project.ts';

/**
 * Which node fits the type of which scene: `A` lines are accepted, `R` lines
 * refused, by either TypeScript. The scenes are inherited, instanced and nested.
 */
const SOURCE = `
import { Base } from './base'; import { Child } from './child'; import { Mob } from './mob';
type SB = GodotScenes['res://base.tscn']; type SC = GodotScenes['res://child.tscn'];
type SM = GodotScenes['res://mob.tscn']; type SL = GodotScenes['res://lvl.tscn'];
declare const sb: SB; declare const sc: SC; declare const sm: SM; declare const sl: SL;
declare const n: Node; declare const cond: boolean; declare function takeNode(x: Node): void;
declare function gen<T extends Node>(x: T): T; declare function two<T>(a: T, b: T): T;
/*A inherited scene as its base*/ const a1: SB = sc;
/*R base as the scene inheriting it*/ const a2: SC = sb;
/*R another scene*/ const a3: SM = sb;
/*R another scene, the other way*/ const a4: SB = sm;
/*R same script, other nodes*/ const a5: SB = sl.get_node('Bare');
/*A engine class*/ const a6: Node2D = sb;
/*A script of the base*/ const a7: Base = sc;
/*A own script*/ const a8: Child = sc;
/*R another script*/ const a9: Mob = sb;
/*A field*/ const b1: { s: SB } = { s: sc };
/*A array*/ const b2: SB[] = [sb, sc];
/*A generic*/ const b3: SB = gen(sb);
/*A base and inherited in one*/ const b4 = two(sb, sc);
/*A packed base*/ const b5: PackedScene<SB> = load('res://child.tscn')!;
/*A packed script*/ const b6: PackedScene<Base> = load('res://child.tscn')!;
/*R packed other*/ const b7: PackedScene<SM> = load('res://child.tscn')!;
/*A new instance*/ const b8: SB = load('res://child.tscn')!.instantiate();
/*A callback for the base*/ const b9: (x: SC) => void = (x: SB) => {};
/*R callback for the inherited*/ const c1: (x: SB) => void = (x: SC) => {};
/*A callback for any node*/ const c2: (x: SB) => void = takeNode;
/*A instance as its scene*/ const c3: SC = sl.get_node('D1');
/*A instance as the base*/ const c4: SB = sl.get_node('D1');
/*A instance with a child of its own*/ const c5: SC = sl.get_node('C1');
/*A instance or null*/ const c6: SC | null = sl.get_node_or_null('D1');
/*A two instances*/ let d1 = sl.get_node('D1'); d1 = sl.get_node('D2');
/*A two instances, generic*/ two(sl.get_node('D1'), sl.get_node('D2'));
/*A two instances in an array*/ const d2 = [sl.get_node('D1')]; d2.append(sl.get_node('D2'));
/*A instances of two levels*/ const d3 = two(sl.get_node('D1'), sl.get_node('C1'));
/*A same node of two scenes*/ let d4 = sb.get_node('Sprite'); d4 = sc.get_node('Sprite');
/*A nodes without children*/ let d5 = sl.get_node('L1'); d5 = sl.get_node('L2');
/*R nodes of two classes*/ let d6 = sl.get_node('L1'); d6 = sl.get_node('Tm');
/*R nodes with other children*/ let d7 = sl.get_node('PA'); d7 = sl.get_node('PB');
/*A nodes with other children, declared*/ let d8: Node2D = sl.get_node('PA'); d8 = sl.get_node('PB');
/*R child of another class*/ let d9 = sl.get_node('PA'); d9 = sl.get_node('PC');
/*A more children than needed*/ let e1 = sl.get_node('PA'); e1 = sl.get_node('PD');
/*R deep inside an instance*/ const e2: Label = sl.get_node('D1/Sprite');
/*A deep inside an instance*/ const e3: Label = sl.get_node('D1/Sprite/Lbl');
/*A unique name*/ const e4: Label = sc.get_node('%Uni');
/*A node as the scene*/ const e5 = n as SB;
/*A base cast to the inherited*/ const e6 = sb as SC;
/*R cast to another scene*/ const e7 = sb as SM;
/*A comparison*/ const e8 = sb === sc;
`;

const node = (name: string, type: string, parent = '.') =>
  `[node name="${name}" type="${type}" parent="${parent}"]\n`;
const instance = (name: string) =>
  `[node name="${name}" parent="." instance=ExtResource("s")]\n`;
const scene = (name: string, root: string, nodes: string, instanced = '') =>
  `[gd_scene format=3]
[ext_resource type="Script" path="res://scripts/${name}.gd" id="1"]
${instanced && `[ext_resource type="PackedScene" path="res://${instanced}.tscn" id="s"]`}
[node name="Root" ${root}]
script = ExtResource("1")
${nodes}`;

describe('the type of a scene', () => {
  let project: TestProject;
  let roots: string[];
  const expected = SOURCE.split('\n').flatMap(
    (line) => /^\/\*R (.*?)\*\//.exec(line)?.[1] ?? [],
  );
  /** The labels of the lines with an error; the error itself without a label. */
  const labels = (errors: { line: number; message: string }[]) =>
    errors.map(
      ({ line, message }) =>
        /^\/\*[AR] (.*?)\*\//.exec(SOURCE.split('\n')[line]!)?.[1] ?? message,
    );

  beforeAll(() => {
    project = new TestProject();
    const p = project;
    p.write('src/base.ts', 'export class Base extends Node2D { hp: int = 1; }');
    p.write(
      'src/child.ts',
      "import { Base } from './base'; export class Child extends Base { x: int = 1; }",
    );
    p.write('src/mob.ts', 'export class Mob extends CharacterBody2D {}');
    p.write('src/lvl.ts', 'export class Lvl extends Node2D {}');
    p.write('src/use.ts', SOURCE);
    p.write(
      'base.tscn',
      scene(
        'base',
        'type="Node2D"',
        `${node('Sprite', 'Sprite2D')}${node('Lbl', 'Label', 'Sprite')}${node('Uni', 'Label')}unique_name_in_owner = true\n`,
      ),
    );
    p.write(
      'child.tscn',
      scene(
        'child',
        'instance=ExtResource("s")',
        node('Extra', 'Timer'),
        'base',
      ),
    );
    p.write(
      'mob.tscn',
      scene('mob', 'type="CharacterBody2D"', node('Hit', 'Area2D')),
    );
    p.write(
      'lvl.tscn',
      scene(
        'lvl',
        'type="Node2D"',
        [
          instance('C1') + node('In', 'Node2D', 'C1'),
          instance('D1') + instance('D2'),
          node('L1', 'Label') + node('L2', 'Label') + node('Tm', 'Timer'),
          node('PA', 'Node2D') + node('X', 'Label', 'PA'),
          node('PB', 'Node2D') + node('Y', 'Label', 'PB'),
          node('PC', 'Node2D') + node('X', 'Timer', 'PC'),
          node('PD', 'Node2D') + node('X', 'Label', 'PD'),
          `${node('Y', 'Label', 'PD')}[node name="Bare" type="Node2D" parent="."]\nscript = ExtResource("b")\n`,
        ].join(''),
        'child',
      ).replace(
        '\n[node',
        '\n[ext_resource type="Script" path="res://scripts/base.gd" id="b"]\n[node',
      ),
    );
    const tsFiles = ['base', 'child', 'mob', 'lvl', 'use'].map((name) =>
      p.path(`src/${name}.ts`),
    );
    roots = [
      ...tsFiles,
      ...generateTypings({
        rootDir: p.dir,
        tsDir: p.path('src'),
        gdDir: p.path('scripts'),
        files: tsFiles,
        outputDir: p.path('types'),
        scenesDir: p.dir,
        tsConfigPath: p.path('tsconfig.json'),
        godotTypingsDir: `${import.meta.dirname}/../../typings`,
      }).filter((file) => file.endsWith('.d.ts')),
    ].map((file) => file.replace(/\\/g, '/'));
  });
  afterAll(() => project?.dispose());

  it('is a promise about its nodes in TypeScript 7', () => {
    const program = ts.createProgram(roots, COMPILER_OPTIONS);
    const errors = program.getSemanticDiagnostics(roots[4]!);
    program.dispose();
    expect(
      labels(
        errors.map((d) => ({ line: d.startPosition!.line, message: d.text })),
      ),
    ).toEqual(expected);
  });

  it('is the same promise in TypeScript 6', () => {
    const program = ts6.createProgram(roots, {
      target: ts6.ScriptTarget.ESNext,
      module: ts6.ModuleKind.ESNext,
      moduleResolution: ts6.ModuleResolutionKind.Bundler,
      noLib: true,
      strict: true,
      types: [],
    });
    const source = program.getSourceFile(roots[4]!)!;
    const errors = program.getSemanticDiagnostics(source).map((d) => ({
      line: source.getLineAndCharacterOfPosition(d.start!).line,
      message: ts6.flattenDiagnosticMessageText(d.messageText, ' '),
    }));
    expect(labels(errors)).toEqual(expected);
  });
});
