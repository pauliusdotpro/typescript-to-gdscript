import type { Area } from '../feature.ts';
import { featuresOf, type Entry } from '../library-names.ts';

const isEnum =
  "'const' enums can only be used in property or index access expressions";
const kindOf = (name: string): Entry => ({
  use: `new ${name}('no').message`,
  says: `Cannot find name '${name}'`,
});

export const libraryError: Area = {
  title: 'Error',
  section: 'library',
  features: {
    ...featuresOf('Error', {
      constructors: {
        Error: {
          note: '`Error` is Godot’s enum of error codes: return one of those, or call `push_error()`.',
          test262: ['error-cause'],
          cases: {
            refused: {
              run: "return new Error('no') != null;",
              status: 'refused',
              by: 'typescript',
              says: 'This expression is not constructable.',
            },
            call: {
              run: "return Error('no') != null;",
              status: 'refused',
              by: 'typescript',
              says: 'This expression is not callable.',
            },
            cause: {
              run: "return new Error('no', { cause: 1 }) != null;",
              status: 'refused',
              by: 'typescript',
              says: 'This expression is not constructable.',
            },
          },
        },
      },
      statics: {
        isError: {
          use: 'Error.isError(5)',
          test262: ['Error.isError'],
          js: false,
        },
      },
      members: {
        message: {
          use: "new Error('no').message",
          says: isEnum,
          note: 'Use `error_string(code)`.',
        },
        name: { use: "new Error('no').name", says: isEnum },
        stack: {
          use: "new Error('no').stack != null",
          says: isEnum,
          note: 'Use `get_stack()` or `print_stack()`.',
          test262: ['error-stack-accessor'],
        },
        cause: {
          use: "new Error('no', { cause: 1 }).cause",
          says: isEnum,
          test262: ['error-cause'],
        },
      },
    }),
    ...Object.assign(
      {},
      ...[
        'EvalError',
        'RangeError',
        'ReferenceError',
        'SyntaxError',
        'TypeError',
        'URIError',
      ].map((name) =>
        featuresOf(name, { constructors: { [name]: kindOf(name) } }),
      ),
    ),
    ...featuresOf('AggregateError', {
      says: "Cannot find name 'AggregateError'",
      constructors: {
        AggregateError: {
          use: "new AggregateError([1], 'no').message",
          test262: ['AggregateError'],
        },
      },
      members: { errors: "new AggregateError([1], 'no').errors" },
    }),
  },
};
