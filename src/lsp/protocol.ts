/** The part of the Language Server Protocol (3.17) this server speaks. */

/** Counted from 0, `character` in UTF-16 code units. */
export interface Position {
  line: number;
  character: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export interface TextChange {
  /** Without one, `text` replaces the whole document. */
  range?: Range;
  text: string;
}

export const Severity = { Error: 1, Warning: 2 } as const;

export interface Diagnostic {
  range: Range;
  severity: (typeof Severity)[keyof typeof Severity];
  code: number;
  source: 'tstogd' | 'ts';
  message: string;
}

export type DiagnosticReport =
  | { kind: 'full'; resultId: string; items: Diagnostic[] }
  | { kind: 'unchanged'; resultId: string };

export interface TextDocumentId {
  textDocument: { uri: string };
}

export interface DidOpenParams {
  textDocument: { uri: string; version: number; text: string };
}

export interface DidChangeParams {
  textDocument: { uri: string; version: number };
  contentChanges: TextChange[];
}

export interface DidChangeWatchedFilesParams {
  changes: { uri: string }[];
}

export interface DiagnosticParams extends TextDocumentId {
  previousResultId?: string;
}

export interface InitializeParams {
  processId?: number | null;
  capabilities?: {
    textDocument?: { diagnostic?: object };
    workspace?: {
      diagnostics?: { refreshSupport?: boolean };
      didChangeWatchedFiles?: { dynamicRegistration?: boolean };
    };
  };
}

export const MessageType = { Error: 1, Warning: 2, Info: 3, Log: 4 } as const;

/**
 * Not part of the protocol: which of TypeScript's own errors in a script mean
 * nothing here (`TsNoise[]`). The VS Code extension hides them.
 */
export const TYPESCRIPT_NOISE = 'tstogd/typescriptNoise';
