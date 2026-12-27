import type { Area } from '../feature.ts';
import { withFound } from '../found/index.ts';
import { literalsNumbers } from './literals.ts';
import { literalsText } from './literals-text.ts';
import { literalsCollections } from './literals-collections.ts';
import { literalsLexical } from './literals-lexical.ts';
import { operatorsArithmetic } from './operators-arithmetic.ts';
import { operatorsAssignment } from './operators-assignment.ts';
import { operatorsComparison } from './operators-comparison.ts';
import { operatorsLogical } from './operators-logical.ts';
import { operatorsBitwise } from './operators-bitwise.ts';
import { operatorsObjects } from './operators-objects.ts';
import { operatorsEvaluation } from './operators-evaluation.ts';
import { destructuring } from './destructuring.ts';
import { declarations } from './statements.ts';
import { hoisting } from './statements-hoisting.ts';
import { simpleStatements } from './statements-simple.ts';
import { branches } from './statements-branches.ts';
import { switches } from './statements-switch.ts';
import { loops } from './statements-loops.ts';
import { jumps } from './statements-jumps.ts';
import { returns } from './statements-return.ts';
import { errors } from './statements-errors.ts';
import { iteration } from './iteration.ts';
import { generators } from './iteration-generators.ts';
import { functions } from './functions.ts';
import { parameters } from './functions-parameters.ts';
import { functionValues } from './functions-values.ts';
import { recursion } from './functions-recursion.ts';
import { closures } from './functions-closures.ts';
import { callbacks } from './functions-callbacks.ts';
import { recursiveArrows } from './functions-recursive-arrows.ts';
import { sharedVariables } from './functions-shared-variables.ts';
import { asyncFunctions } from './async.ts';
import { awaiting } from './async-await.ts';
import { promises } from './async-promises.ts';
import { classes } from './classes.ts';
import { classesFields } from './classes-fields.ts';
import { classesFieldOrder } from './classes-field-order.ts';
import { classesInheritance } from './classes-inheritance.ts';
import { classesSuper } from './classes-super.ts';
import { classesMethods } from './classes-methods.ts';
import { classesOverride } from './classes-override.ts';
import { classesStatic } from './classes-static.ts';
import { classesPrivate } from './classes-private.ts';
import { classesObjects } from './classes-objects.ts';
import { classesDecorators } from './classes-decorators.ts';
import { modules } from './modules.ts';
import { modulesExports } from './modules-exports.ts';
import { modulesRuntime } from './modules-runtime.ts';
import { typesBasic } from './types-basic.ts';
import { typesSpecial } from './types-special.ts';
import { typesCollections } from './types-collections.ts';
import { typesObjects } from './types-objects.ts';
import { typesAliases } from './types-aliases.ts';
import { typesInterfaces } from './types-interfaces.ts';
import { typesGenerics } from './types-generics.ts';
import { typesOperators } from './types-operators.ts';
import { typesUtility } from './types-utility.ts';
import { typesUtilityMore } from './types-utility-more.ts';
import { typesFunctions } from './types-functions.ts';
import { typesSignatures } from './types-signatures.ts';
import { typesNarrowing } from './types-narrowing.ts';
import { typesNarrowingFlow } from './types-narrowing-flow.ts';
import { typesAssertions } from './types-assertions.ts';
import { typesComments } from './types-comments.ts';
import { typesStrictness } from './types-strictness.ts';
import { classTypes } from './class-types.ts';
import { classTypesMore } from './class-types-more.ts';
import { enums } from './enums.ts';
import { enumsUse } from './enums-use.ts';
import { namespaces } from './namespaces.ts';
import { namespacesDeclare } from './namespaces-declare.ts';
import { typesChecks } from './types-checks.ts';
import { typesChecksMore } from './types-checks-more.ts';
import { typesChecksEngine } from './types-checks-engine.ts';
import { libraryGlobals } from './library.ts';
import { libraryArray } from './library-array.ts';
import { libraryString } from './library-string.ts';
import { libraryNumber } from './library-number.ts';
import { libraryMath } from './library-math.ts';
import { libraryObject } from './library-object.ts';
import { libraryJson } from './library-json.ts';
import { libraryCollections } from './library-collections.ts';
import { libraryIterator } from './library-iterator.ts';
import { libraryPromise } from './library-promise.ts';
import { libraryFunction } from './library-function.ts';
import { libraryError } from './library-error.ts';
import { libraryRegExp } from './library-regexp.ts';
import { libraryRegExpSyntax } from './library-regexp-syntax.ts';
import { libraryDate } from './library-date.ts';
import { libraryReflect } from './library-reflect.ts';
import { libraryBinary } from './library-binary.ts';
import { libraryIntl } from './library-intl.ts';
import { libraryHost } from './library-host.ts';
import { libraryNext } from './library-next.ts';
import { libraryGodot } from './library-godot.ts';
import { godotScripts } from './godot-scripts.ts';
import { godotClasses } from './godot-classes.ts';
import { godotVariables } from './godot-variables.ts';
import { godotFunctions } from './godot-functions.ts';
import { godotFlow } from './godot-flow.ts';
import { godotMatch } from './godot-match.ts';
import { godotSignals } from './godot-signals.ts';
import { godotContainers } from './godot-containers.ts';
import { godotOperators } from './godot-operators.ts';
import { godotText } from './godot-text.ts';
import { godotNodes } from './godot-nodes.ts';
import { godotAnnotations } from './godot-annotations.ts';
import { godotExports } from './godot-exports.ts';
import { godotHelpers } from './godot-helpers.ts';

/** Every area, in the order of the report. */
export const AREAS: Record<string, Area> = withFound({
  literalsNumbers,
  literalsText,
  literalsCollections,
  literalsLexical,
  operatorsArithmetic,
  operatorsAssignment,
  operatorsComparison,
  operatorsLogical,
  operatorsBitwise,
  operatorsObjects,
  operatorsEvaluation,
  destructuring,
  declarations,
  hoisting,
  simpleStatements,
  branches,
  switches,
  loops,
  jumps,
  returns,
  errors,
  iteration,
  generators,
  functions,
  parameters,
  functionValues,
  recursion,
  closures,
  sharedVariables,
  recursiveArrows,
  callbacks,
  asyncFunctions,
  awaiting,
  promises,
  classes,
  classesFields,
  classesFieldOrder,
  classesInheritance,
  classesSuper,
  classesMethods,
  classesOverride,
  classesStatic,
  classesPrivate,
  classesObjects,
  classesDecorators,
  modules,
  modulesExports,
  modulesRuntime,
  typesBasic,
  typesSpecial,
  typesCollections,
  typesObjects,
  typesAliases,
  typesInterfaces,
  typesGenerics,
  typesOperators,
  typesUtility,
  typesUtilityMore,
  typesFunctions,
  typesSignatures,
  typesNarrowing,
  typesNarrowingFlow,
  typesAssertions,
  typesComments,
  typesStrictness,
  classTypes,
  classTypesMore,
  enums,
  enumsUse,
  namespaces,
  namespacesDeclare,
  typesChecks,
  typesChecksMore,
  typesChecksEngine,
  libraryGlobals,
  libraryArray,
  libraryString,
  libraryNumber,
  libraryMath,
  libraryObject,
  libraryJson,
  libraryCollections,
  libraryIterator,
  libraryPromise,
  libraryFunction,
  libraryError,
  libraryRegExp,
  libraryRegExpSyntax,
  libraryDate,
  libraryReflect,
  libraryBinary,
  libraryIntl,
  libraryHost,
  libraryNext,
  libraryGodot,
  godotScripts,
  godotClasses,
  godotVariables,
  godotFunctions,
  godotFlow,
  godotMatch,
  godotSignals,
  godotContainers,
  godotOperators,
  godotText,
  godotNodes,
  godotAnnotations,
  godotExports,
  godotHelpers,
});
