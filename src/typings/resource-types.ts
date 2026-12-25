import { readFileSync, writeFileSync } from 'fs';
import { extname, resolve } from 'path';
import {
  resourceParser,
  getSectionAttr,
  getSectionExtResource,
} from './scene-parser.ts';
import { resolveRegistry } from '../config/index.ts';
import type { GodotClassRegistry } from './godot-registry.ts';
import { SyntaxType } from '../parser/godot-resource/types.ts';
import {
  absPathToResPath,
  resolveResourceUid,
} from './scene-utils.ts';
import { findAssetFiles, ASSET_EXTENSION_MAP } from './project-files.ts';

/**
 * Writes `_resources.d.ts`: a `GodotResources` entry, under its `res://` path
 * and its uid, for every asset in the project. An imported scene (a `.glb`)
 * gets a tree as well, for the scenes that instance it: its root node is known,
 * what is below is not. Returns the file written, or
 * undefined when the project has no assets.
 */
export function writeResourcesTyping(
  rootDir: string,
  ignore: string[],
  outputDir: string,
): string | undefined {
  const lines: string[] = [];
  const trees: string[] = [];
  for (const assetFile of findAssetFiles(rootDir, rootDir, ignore)) {
    const ext = extname(assetFile).toLowerCase();
    // Scenes and scripts get their entries from their own generators.
    if (ext === '.tscn' || ext === '.gd') continue;
    const resPath = absPathToResPath(assetFile, rootDir);
    const rootNode = importedSceneRoot(assetFile);
    const type = rootNode
      ? `PackedScene<${rootNode}>`
      : resourceTypeExpression(assetFile);
    if (rootNode) {
      trees.push(`    "${resPath}": { [__node_type]: ${rootNode} };`);
    }
    lines.push(`    "${resPath}": ${type};`);
    const uid = resolveResourceUid(assetFile);
    if (uid) lines.push(`    "${uid}": ${type};`);
  }
  if (lines.length === 0) return undefined;

  const resourcesPath = resolve(outputDir, '_resources.d.ts');
  writeFileSync(
    resourcesPath,
    [
      '// AUTO-GENERATED — do not edit manually.\n',
      'declare global {',
      '  interface GodotResources {',
      ...lines,
      '  }',
      ...(trees.length > 0
        ? ['  interface GodotSceneTrees {', ...trees, '  }']
        : []),
      '}\n',
      'export {}',
    ].join('\n'),
  );
  return resourcesPath;
}

/**
 * The root node class of a scene Godot imports from a 3D file, undefined for
 * any other asset. It is a `Node3D` unless the import settings beside the file
 * say otherwise; those can also turn the file into something that is no scene.
 */
function importedSceneRoot(assetFile: string): string | undefined {
  const ext = extname(assetFile).toLowerCase();
  if (ASSET_EXTENSION_MAP[ext] !== 'PackedScene') return undefined;
  const settings = importSettings(assetFile);
  const type = /^type="(\w+)"/m.exec(settings)?.[1];
  if (type && type !== 'PackedScene') return undefined;
  const root = /^nodes\/root_type="(\w+)"/m.exec(settings)?.[1];
  if (!root) return 'Node3D';
  // A script class may not be global in TypeScript.
  return registry()?.hasClass(root) ? root : 'Node';
}

function importSettings(assetFile: string): string {
  try {
    return readFileSync(assetFile + '.import', 'utf-8');
  } catch {
    return '';
  }
}

function registry(): GodotClassRegistry | undefined {
  try {
    return resolveRegistry();
  } catch {
    return undefined;
  }
}

/**
 * The type of an asset file. A `.tres` / `.res` is what its root resource is:
 * the class in its `[gd_resource]` header, or — when the root has a script —
 * that script, looked up in `GodotScripts` by path the way a scene node's
 * script is, so a script without `class_name` types it too. Other assets are
 * typed by extension.
 */
function resourceTypeExpression(assetFile: string): string {
  const ext = extname(assetFile).toLowerCase();
  const imported = /^type="(\w+)"/m.exec(importSettings(assetFile))?.[1];
  const byExtension = ASSET_EXTENSION_MAP[ext] ?? 'Resource';
  // A model imported as an animation library or a mesh.
  if (byExtension === 'PackedScene') return imported ?? byExtension;
  if (ext !== '.tres' && ext !== '.res') return byExtension;
  const root = parseResourceRoot(assetFile);
  const header = root?.type ?? byExtension;
  return root?.scriptResPath
    ? `_GDGetInterfaceResource<GodotScripts, "${root.scriptResPath}", ${header}>`
    : header;
}

/**
 * The header class and attached script of a text resource's root. Undefined
 * when the file can't be read or parsed (a binary `.res`, a corrupt file).
 */
function parseResourceRoot(
  filePath: string,
): { type?: string; scriptResPath?: string } | undefined {
  try {
    const root = resourceParser.parse(readFileSync(filePath, 'utf-8'));
    let type: string | undefined;
    let scriptId: string | undefined;
    const scripts = new Map<string, string>();
    for (const section of root.namedChildren) {
      if (section.type !== SyntaxType.Section) continue;
      const name = section.namedChildren.find(
        (c) => c.type === SyntaxType.Identifier,
      )?.text;
      if (name === 'gd_resource') {
        type = getSectionAttr(section, 'type');
      } else if (
        name === 'ext_resource' &&
        getSectionAttr(section, 'type') === 'Script'
      ) {
        const id = getSectionAttr(section, 'id');
        const path = getSectionAttr(section, 'path');
        if (id && path) scripts.set(id, path);
      } else if (name === 'resource') {
        scriptId = getSectionExtResource(section, 'script');
      }
    }
    return { type, scriptResPath: scriptId && scripts.get(scriptId) };
  } catch {
    return undefined;
  }
}
