import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { TestProject } from '../output/test-project.ts';

/** Node paths of one scene, type-checked in a real project. */
describe('Node paths of a scene', () => {
  let project: TestProject;

  beforeEach(() => {
    project = new TestProject();
  });
  afterEach(() => {
    project.dispose();
  });

  const scene = (nodes: string) => `[gd_scene load_steps=4 format=3]

[ext_resource type="Script" path="res://scripts/main.gd" id="1"]
[ext_resource type="PackedScene" path="res://model.glb" id="2"]
[ext_resource type="PackedScene" path="res://sprite.gltf" id="3"]
[ext_resource type="PackedScene" path="res://excluded/other.tscn" id="4"]

[node name="Main" type="Node"]
script = ExtResource("1")

${nodes}`;

  const main = (body: string) =>
    `export class _Main extends Node {\n  _ready(): void {\n${body}\n  }\n}\n`;

  async function errors(): Promise<string> {
    const { stdout, stderr } = await project.cli('convert');
    return stdout + stderr;
  }

  it('survives an instance of an imported or unknown scene', async () => {
    project.write('model.glb', 'glTF');
    project.write('sprite.gltf', '{}');
    project.write(
      'sprite.gltf.import',
      '[remap]\nimporter="scene"\ntype="PackedScene"\n[params]\nnodes/root_type="CharacterBody3D"\n',
    );
    project.write(
      'main.tscn',
      scene(`[node name="Model" parent="." instance=ExtResource("2")]

[node name="Body" parent="." instance=ExtResource("3")]

[node name="Other" parent="." instance=ExtResource("4")]

[node name="Title" type="Label" parent="."]
`),
    );
    project.write(
      'src/main.ts',
      main(`    const model: Node3D = this.get_node('Model');
    const body: CharacterBody3D = this.get_node('Body');
    const other: Node = this.get_node('Other');
    const title: Label = this.get_node('Title');
    print(model, body, other, title, load('res://model.glb').instantiate());
    const wrong: Timer = this.get_node('Title');
    print(wrong);`),
    );
    const output = await errors();
    expect(output).toMatch(/main\.ts:8:11/);
    expect(output).toMatch(/TS\s+: 1 error/);
  });

  it('keeps nodes apart whose names give the same type name', async () => {
    project.write(
      'main.tscn',
      scene(`[node name="Tree" type="Sprite2D" parent="."]

[node name="Leaf" type="Label" parent="Tree"]

[node name="Tree_Leaf" type="Timer" parent="."]

[node name="Array" type="Label" parent="."]
`),
    );
    project.write(
      'src/main.ts',
      main(`    const tree: Sprite2D = this.get_node('Tree');
    const leaf: Label = this.get_node('Tree/Leaf');
    const timer: Timer = this.get_node('Tree_Leaf');
    const array: Label = this.get_node('Array');
    print(tree, leaf, timer, array);`),
    );
    expect(await errors()).not.toContain('error');
  });

  it('takes any name for a group', async () => {
    const groups = (names: string) =>
      `[node name="Title" type="Label" parent="." groups=[${names}]]\n`;
    project.write(
      'main.tscn',
      scene(groups('"while recording", "while_recording", "1st"')),
    );
    project.write(
      'src/main.ts',
      main(`    const tree = this.get_tree();
    for (const label of tree.get_nodes_in_group('while recording')) print(label.text);
    for (const label of tree.get_nodes_in_group('1st')) print(label.text);`),
    );
    expect(await errors()).not.toContain('error');
  });
});
