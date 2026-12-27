import { mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
import type { GodotProject } from '../godot-project.ts';

/** What Godot reports about itself, see `--dump-extension-api`. */
export interface EngineApi {
  header: { version_full_name: string };
  global_constants: Named[];
  global_enums: ApiEnum[];
  utility_functions: ApiMethod[];
  builtin_classes: BuiltinClass[];
  classes: EngineClass[];
  singletons: { name: string; type: string }[];
}
interface Named {
  name: string;
}
export interface ApiEnum extends Named {
  values: { name: string; value: number }[];
}
export interface ApiArgument extends Named {
  type: string;
  meta?: string;
  default_value?: string;
}
export interface ApiMethod extends Named {
  return_type?: string;
  return_value?: { type: string; meta?: string };
  is_vararg?: boolean;
  is_static?: boolean;
  is_virtual?: boolean;
  arguments?: ApiArgument[];
}
export interface BuiltinClass extends Named {
  indexing_return_type?: string;
  members?: { name: string; type: string }[];
  constants?: { name: string; type: string }[];
  enums?: ApiEnum[];
  operators?: { name: string; right_type?: string; return_type: string }[];
  methods?: ApiMethod[];
  constructors?: { arguments?: ApiArgument[] }[];
}
export interface EngineClass extends Named {
  inherits?: string;
  is_instantiable: boolean;
  api_type: 'core' | 'editor';
  constants?: Named[];
  enums?: ApiEnum[];
  methods?: ApiMethod[];
  signals?: { name: string; arguments?: ApiArgument[] }[];
  properties?: {
    name: string;
    type: string;
    setter?: string;
    getter?: string;
  }[];
}

/** Asks the Godot the tests run with. */
export async function dumpEngineApi(project: GodotProject): Promise<EngineApi> {
  mkdirSync(project.dir, { recursive: true });
  await project.run(['--dump-extension-api']);
  return JSON.parse(
    readFileSync(join(project.dir, 'extension_api.json'), 'utf-8'),
  ) as EngineApi;
}

export const returnTypeOf = (method: ApiMethod): string | undefined =>
  method.return_value?.type ?? method.return_type;
