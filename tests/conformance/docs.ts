import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(import.meta.dirname, '../..');
const SYNTAX =
  'https://github.com/pauliusdotpro/typescript-to-gdscript/blob/master/SYNTAX.md';
const PAGES: Record<string, string> = {
  caveats: 'guide/caveats',
  'math-and-value-types': 'guide/math-and-value-types',
  'transform-rules': 'reference/transform-rules',
  'gd-helpers': 'reference/gd-helpers',
  'javascript-names': 'reference/javascript-names',
};

const plain = (text: string) =>
  text.toLowerCase().replaceAll('`', '').replaceAll('*', '').trim();

/** A link to the heading that `doc` of a case names, or an error. */
export function linkTo(doc: string): string {
  const [, page, heading] = /^(?:.*\/)?([\w-]+): (.+)$/.exec(doc) ?? [];
  if (page === undefined) throw new Error(`Not "page: heading": ${doc}`);
  const slug = PAGES[page];
  if (slug === undefined && page !== 'SYNTAX') {
    throw new Error(`No such page: ${doc}`);
  }
  const file = slug ? `site/src/content/docs/${slug}.md` : 'SYNTAX.md';
  const found = [
    ...readFileSync(join(ROOT, file), 'utf-8').matchAll(/^#+ (.+)$/gm),
  ]
    .map((match) => match[1]!)
    .find((text) => plain(text).startsWith(plain(heading!)));
  if (found === undefined) throw new Error(`No such heading: ${doc}`);
  // As GitHub and Starlight name them.
  const anchor = plain(found)
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replaceAll(/\s/g, '-');
  return slug === undefined
    ? `[${found}](${SYNTAX}#${anchor})`
    : `[${found}](/typescript-to-gdscript/${slug}/#${anchor})`;
}
