import { relative } from 'path';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import type { WatcherOptions } from './types.ts';

/** One line about a file, to `onDiagnostic` or the console. */
export function logMessage(
  options: WatcherOptions,
  file: string,
  message: string,
  severity: string,
): void {
  if (severity === 'debug' && !options.debug) return;
  if (options.onDiagnostic) {
    options.onDiagnostic(file, message, severity);
    return;
  }
  const prefix =
    severity === 'error' ? 'ERROR' : severity === 'warning' ? 'WARN' : 'INFO';
  const name = relative(options.rootDir, file);
  console.log(`[${prefix}] ${name ? `${name}: ` : ''}${message}`);
}

export function logDiagnostics(
  options: WatcherOptions,
  diagnostics: TransformDiagnostic[],
): void {
  for (const d of diagnostics) {
    // Map type-error → warning for log colouring; watch treats type-errors as non-blocking.
    const severity = d.severity === 'type-error' ? 'warning' : d.severity;
    logMessage(
      options,
      d.file,
      `[${d.severity}] ${d.message} (${d.line}:${d.column})`,
      severity,
    );
  }
}

/** The counts of the initial scan, without the zeros. */
export function describeScan(counts: {
  converted: number;
  skipped: number;
  errors: number;
}): string {
  const parts = [
    [counts.converted, 'converted'],
    [counts.skipped, 'cached'],
    [counts.errors, 'error(s)'],
  ] as const;
  return (
    parts
      .filter(([count]) => count !== 0)
      .map(([count, what]) => `${count} ${what}`)
      .join(', ') || 'no .ts files found'
  );
}
