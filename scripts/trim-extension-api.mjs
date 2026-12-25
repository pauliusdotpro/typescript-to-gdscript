/**
 * Writes `typings-overrides/extension-api.json` from a full API dump, keeping
 * only what `src/typings/extension-api.ts` reads. For a new Godot version:
 *
 *   godot --headless --dump-extension-api-with-docs
 *   node scripts/trim-extension-api.mjs extension_api.json
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , source] = process.argv;
if (!source) {
  console.error(
    'Usage: node scripts/trim-extension-api.mjs <extension_api.json>',
  );
  process.exit(1);
}
const api = JSON.parse(readFileSync(source, 'utf8'));
if (!api.classes.some((c) => c.description)) {
  console.error('This dump has no docs. Use --dump-extension-api-with-docs.');
  process.exit(1);
}

const isRequired = (value) => value?.meta === 'required';

const classes = api.classes.map((c) => {
  const accessors = new Set(
    (c.properties ?? []).flatMap((p) => [p.setter, p.getter]),
  );
  const methods = (c.methods ?? [])
    .filter(
      (m) =>
        isRequired(m.return_value) ||
        m.arguments?.some(isRequired) ||
        // An accessor the docs may only know through its property.
        (accessors.has(m.name) &&
          !m.description &&
          m.arguments?.some((a) => a.default_value !== undefined)),
    )
    .map((m) => ({
      name: m.name,
      ...(isRequired(m.return_value)
        ? { return_value: { meta: 'required' } }
        : {}),
      ...(m.arguments
        ? {
            arguments: m.arguments.map((a) => ({
              name: a.name,
              ...(isRequired(a) ? { meta: 'required' } : {}),
              ...(a.default_value !== undefined
                ? { default_value: a.default_value }
                : {}),
            })),
          }
        : {}),
    }));
  const properties = (c.properties ?? [])
    .filter((p) => !p.description)
    .map(({ name, type, setter, getter }) => ({ name, type, setter, getter }));
  return {
    name: c.name,
    ...(c.is_instantiable ? {} : { is_instantiable: false }),
    ...(methods.length ? { methods } : {}),
    ...(properties.length ? { properties } : {}),
  };
});

const target = new URL(
  '../typings-overrides/extension-api.json',
  import.meta.url,
);
const kept = classes.filter((c) => Object.keys(c).length > 1);
writeFileSync(
  target,
  `{\n"version": ${JSON.stringify(api.header.version_full_name)},\n"classes": [\n` +
    kept.map((c) => JSON.stringify(c)).join(',\n') +
    '\n]\n}\n',
);
console.log(`${kept.length} classes written to ${target.pathname}`);
