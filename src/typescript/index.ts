/**
 * Everything tstogd uses of TypeScript 7. This folder is the only place that
 * imports from the `typescript/*` entry points: their API is young, and may
 * still change in a minor version.
 *
 * The compiler itself is a native process that answers over a pipe
 * (`api.ts`). Nodes and types are local objects, but each question to the type
 * checker is a round trip, so ask through `getTypeChecker`, which remembers
 * the answers (`checker.ts`).
 */
export * from 'typescript/ast';
export {
  API,
  DiagnosticCategory,
  ElementFlags,
  IndexKind,
  ModuleKind,
  ModuleResolutionKind,
  ScriptTarget,
  ObjectFlags,
  Program,
  Signature,
  SignatureKind,
  Symbol,
  SymbolFlags,
  TypeFlags,
  TypeFormatFlags,
  flattenDiagnosticMessage,
  type APIOptions,
  type CompilerOptions,
  type Diagnostic,
  type IndexInfo,
  type InterfaceType,
  type LiteralType,
  type NodeHandle,
  type ParsedCommandLine,
  type RawCompilerOptions,
  type SyntheticProjectId,
  type Snapshot,
  type TupleTypeReference,
  type Type,
  type TypeReference,
  type IntersectionType,
  type UnionType,
} from 'typescript/sync';
export { createVariableStatement } from 'typescript/ast/factory';
export { createFileSystem, createFileSystemLayer } from 'typescript/fs';
export { version } from 'typescript';
export * from './api.ts';
export * from './checker.ts';
export * from './nodes.ts';
export { TypeScriptStopped, withRestart } from './process.ts';
export * from './program.ts';
