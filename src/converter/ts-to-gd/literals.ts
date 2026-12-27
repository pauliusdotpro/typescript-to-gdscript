import * as ts from '../../typescript/index.ts';
import type { TransformerDelegate } from './transformer-types.ts';

// ---- Strings ----

/** Text with no escapes in it (an identifier, a key) as a GDScript string body. */
export function escapeGdString(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Escapes that mean the same in both languages. */
const SHARED_ESCAPES = new Set(['b', 'f', 'n', 'r', 't', 'v', '"', '\\']);

/**
 * Characters that change the direction of the text around them. Godot refuses
 * them written out, and takes them escaped.
 */
const DIRECTION_CHARS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

const ESCAPE =
  /\\(?:x([0-9a-fA-F]{2})|u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|(\r\n|[^]))|"|\r\n?|[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

function unicodeEscape(code: number): string {
  return code > 0xffff
    ? `\\U${code.toString(16).padStart(6, '0')}`
    : `\\u${code.toString(16).padStart(4, '0')}`;
}

/**
 * What stands between the quotes of a TypeScript string or template, as the
 * body of a double-quoted GDScript string.
 *
 * It works on the source text, so an escape stays the escape the user wrote
 * wherever GDScript has it. The languages differ on the rest: TypeScript
 * drops the backslash of an escape it doesn't know (`"\a"` is `a`, a bell in
 * GDScript; `` \` `` is an error there), and GDScript has no `\x41`,
 * `\u{1F600}` or `\0`. Its strings can't hold a NUL at all.
 */
function gdStringBody(
  t: TransformerDelegate,
  node: ts.Node,
  source: string,
): string {
  let hasNul = false;
  const body = source.replace(
    ESCAPE,
    (
      match: string,
      hex?: string,
      codePoint?: string,
      unit?: string,
      char?: string,
    ) => {
      const digits = hex ?? codePoint ?? unit;
      if (digits !== undefined) {
        const code = parseInt(digits, 16);
        if (code === 0) hasNul = true;
        return unit === undefined ? unicodeEscape(code) : match;
      }
      if (char === undefined) {
        // A quote or a direction character, written bare. TypeScript reads a
        // template's CR LF as LF.
        if (match === '"') return '\\"';
        return match.startsWith('\r')
          ? '\n'
          : unicodeEscape(match.codePointAt(0)!);
      }
      if (char === '0') hasNul = true;
      if (SHARED_ESCAPES.has(char)) return match;
      // A line continuation adds nothing to the string.
      if (/^[\r\n\u2028\u2029]/.test(char)) return '';
      return DIRECTION_CHARS.test(char)
        ? unicodeEscape(char.codePointAt(0)!)
        : char;
    },
  );
  if (hasNul) {
    t.addDiagnostic(
      node,
      'error',
      'A GDScript string cannot hold a NUL character (`\\0`): Godot ' +
        'replaces it with another one. Use a `PackedByteArray` for binary data.',
    );
  }
  return body;
}

/** A string literal, a template without substitutions, or a template piece. */
export function emitStringLiteral(
  t: TransformerDelegate,
  node:
    | ts.StringLiteralLikeNode
    | ts.TemplateHead
    | ts.TemplateMiddle
    | ts.TemplateTail,
): string {
  const raw = node.getText();
  const closing =
    ts.isTemplateHead(node) || ts.isTemplateMiddle(node) ? '${' : '`';
  const end = ts.isStringLiteral(node) ? 1 : closing.length;
  return `"${gdStringBody(t, node, raw.slice(1, -end))}"`;
}

// ---- Numbers ----

const MAX_INT = 2n ** 63n - 1n;

/**
 * A numeric literal, written as in the source: `100.0` stays a float and `100`
 * an int. Two forms GDScript lacks are respelled: an octal, and a whole number
 * its 64-bit int can't hold, which it cuts off and which goes out as the float
 * it is in TypeScript. So is a fraction with more digits than Godot reads (18,
 * zeros after the point included).
 */
export function emitNumericLiteral(
  t: TransformerDelegate,
  node: ts.NumericLiteral,
): string {
  const raw = node.getText();
  const digits = raw.replaceAll('_', '');
  if (!isIntLiteral(digits)) {
    const mantissa = digits.replace(/e.*$/i, '').replace('.', '');
    return mantissa.length > 17 ? floatText(Number(digits)) : raw;
  }
  const value = BigInt(digits);
  if (value > MAX_INT) return `${value}.0`;
  return /^0o/i.test(digits) ? `${value}` : raw;
}

export function isIntLiteral(digits: string): boolean {
  return /^(?:\d+|0[xob][\da-f]+)$/i.test(digits);
}

/** The shortest text of a float, with what makes it one in GDScript. */
function floatText(value: number): string {
  const text = String(value);
  if (text.length > 17) return value.toExponential();
  return /[.e]/.test(text) ? text : `${text}.0`;
}
