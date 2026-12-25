/**
 * GDScript literals → TypeScript. The two languages share most of their
 * syntax, so what they agree on is copied as written; what TypeScript would
 * read differently (`"\a"`, `r"C:\new"`, a line break inside plain quotes,
 * `007`) is rewritten to the same value.
 */

/**
 * Stands for a line break inside a string until the whole file is put
 * together, so that indenting the lines around it can't reach into the
 * string's value. A Unicode noncharacter: no text holds one.
 */
export const STRING_LINE_BREAK = '\uFDD0';

/** A GDScript string token taken apart: prefix (`r`, `&`, `^`, `$`, `%`), quotes, body. */
interface GdString {
  isRaw: boolean;
  quote: string;
  body: string;
}

const STRING_TOKEN = /^[&^$%]?(r?)("""|'''|"|')([\s\S]*)\2$/;

function parseGdString(text: string): GdString | null {
  const match = STRING_TOKEN.exec(text);
  if (!match) return null;
  // A CRLF is Git's or the editor's; TypeScript reads every line break as `\n`.
  const body = match[3]!.replace(/\r\n/g, '\n');
  return { isRaw: match[1] === 'r', quote: match[2]!, body };
}

export function isTripleQuoted(text: string): boolean {
  return (parseGdString(text)?.quote.length ?? 0) === 3;
}

/**
 * Rewrite the escapes TypeScript reads as something else. `\a` is just an `a`
 * there and `\UXXXXXX` has no equivalent; both become what they stand for,
 * spelled in a way both languages read alike.
 */
function convertEscapes(body: string): string {
  return body.replace(
    /\\(?:U([0-9a-fA-F]{6})|([\s\S]))/g,
    (whole, code: string | undefined, char: string | undefined) => {
      if (code !== undefined) return unicodeText(parseInt(code, 16));
      return char === 'a' ? '\\u0007' : whole;
    },
  );
}

function unicodeText(codePoint: number): string {
  // A control character stays an escape, or it would vanish from sight.
  if (codePoint < 0x20 || (codePoint >= 0x7f && codePoint < 0xa0)) {
    return `\\u${codePoint.toString(16).padStart(4, '0')}`;
  }
  const char = String.fromCodePoint(Math.min(codePoint, 0x10ffff));
  return /["'`\\$]/.test(char) ? `\\${char}` : char;
}

/** Escape every `target` that no backslash escapes yet. */
function escapeUnescaped(body: string, target: RegExp): string {
  return body.replace(/\\[\s\S]|[\s\S]/g, (part) =>
    part.length === 1 && target.test(part) ? `\\${part}` : part,
  );
}

/** The string's content as TypeScript escapes, fit for any kind of quotes. */
function tsBody({ isRaw, body }: GdString): string {
  return isRaw ? body.replace(/\\/g, '\\\\') : convertEscapes(body);
}

/** True when a line of the string ends without a `\` in front of the break. */
function hasLineBreak(body: string): boolean {
  return /\n/.test(body.replace(/\\[\s\S]/g, ''));
}

/**
 * A string as a TypeScript expression: quotes as written, or a template
 * literal for one that runs over several lines.
 */
export function emitString(text: string): string {
  const parsed = parseGdString(text);
  if (!parsed) return text;
  const body = tsBody(parsed);
  if (parsed.quote.length === 3 || hasLineBreak(body)) {
    const content = escapeUnescaped(body, /`/).replace(
      /(\\[\s\S])|\$\{/g,
      (whole, escape: string | undefined) => (escape ? whole : '\\${'),
    );
    return `\`${content}\``.replace(/\n/g, STRING_LINE_BREAK);
  }
  const { quote } = parsed;
  const literal = `${quote}${escapeUnescaped(body, new RegExp(quote))}${quote}`;
  // Only a `\` at the end of a line is left to hold a break here.
  return literal.replace(/\n/g, STRING_LINE_BREAK);
}

/**
 * A string in plain quotes whatever it holds, for a property name or the
 * argument of `StringName()` / `NodePath()` / `get_node()`.
 */
export function emitQuotedString(text: string, preferred: `'` | `"`): string {
  const parsed = parseGdString(text);
  if (!parsed) return `${preferred}${text}${preferred}`;
  const body = tsBody(parsed).replace(/(\\[\s\S])|\r?\n/g, (whole, escape) =>
    escape ? whole : '\\n',
  );
  // Double quotes when single ones would need escaping, and the other way.
  const other = preferred === `'` ? `"` : `'`;
  const quote =
    body.includes(preferred) && !body.includes(other) ? other : preferred;
  return `${quote}${escapeUnescaped(body, new RegExp(quote))}${quote}`;
}

/**
 * The path of `$A/B`, `$"A/B"`, `%Unique`, `%"Unique"/Child`: the parts in
 * the order they are written, without the `$` and the quotes.
 */
export function emitNodePathArgument(text: string): string {
  const parts =
    text.match(/r?"(?:\\[\s\S]|[^"\\])*"|r?'(?:\\[\s\S]|[^'\\])*'|[^"']+/g) ??
    [];
  const body = parts
    .map((part) => {
      const parsed = parseGdString(part);
      if (parsed) return escapeUnescaped(tsBody(parsed), /"/);
      return part.replace(/\\\r?\n/g, '').replace(/\s+/g, '');
    })
    .join('')
    .replace(/^\$/, '');
  return `"${body}"`;
}

/** A number, spelled so TypeScript reads the same value and Godot the same type. */
export function emitNumber(text: string): string {
  if (/^0[xXbB]/.test(text)) {
    return text.replace(/(?<=^0.)_+|_+$/g, '').replace(/_{2,}/g, '_');
  }
  return (
    text
      // `1_` and `1__0` are fine in GDScript only.
      .replace(/_+(?=\D|$)/g, '')
      .replace(/_{2,}/g, '_')
      // A leading zero means octal, or nothing at all, in TypeScript.
      .replace(/^0[0_]*(?=\d)/, '')
      // `1.` stays a float that a member access can follow.
      .replace(/\.(?=$|[eE])/, '.0')
  );
}
