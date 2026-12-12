import { ValidationError } from './errors';

import type {
  ChildPattern,
  MdcxSchema,
  NodeRule,
  NodeSelector,
  StandardSchemaV1,
} from './types';

/** a content-model step with its bounds resolved */
export interface ResolvedPattern {
  readonly selectors: readonly NodeSelector[];
  readonly min: number;
  readonly max: number;
}

/** selector syntax: one namespace or `*`, a colon, one type or `*` */
const SELECTOR = /^[^\s:]+:[^\s:]+$/u;

/**
 * rejects a malformed schema before any document check runs
 * @param schema caller-supplied schema
 * @throws {ValidationError} with code MDCX_SCHEMA_INVALID
 */
export function checkSchema(schema: MdcxSchema): void {
  // untyped callers can pass anything, so check the runtime value
  const value: unknown = schema;

  if (typeof value !== 'object' || value === null) {
    throw invalid('The schema must be an object.');
  }

  if (
    schema.unknown !== undefined &&
    !['allow', 'reject'].includes(schema.unknown)
  ) {
    throw invalid('The schema option "unknown" must be "allow" or "reject".');
  }

  for (const selector of listSelectors(schema.root)) {
    checkSelector(selector, 'root');
  }

  for (const [selector, rule] of Object.entries(schema.nodes ?? {})) {
    checkSelector(selector, 'nodes');
    checkRule(selector, rule);
  }
}

/**
 * finds the most specific rule for a node selector
 * @param schema checked schema
 * @param kind node namespace
 * @param type node classification
 * @returns the applicable rule, or undefined when none matches
 */
export function findRule(
  schema: MdcxSchema,
  kind: string,
  type: string,
): NodeRule | undefined {
  const nodes: Partial<Record<string, NodeRule>> = schema.nodes ?? {};

  return (
    nodes[`${kind}:${type}`] ??
    nodes[`${kind}:*`] ??
    nodes[`*:${type}`] ??
    nodes['*:*']
  );
}

/**
 * tests a node against a selector, honouring `*` on either side
 * @param selector `kind:type` selector
 * @param kind node namespace
 * @param type node classification
 * @returns whether the selector matches
 */
export function matchesSelector(
  selector: NodeSelector,
  kind: string,
  type: string,
): boolean {
  const separator = selector.indexOf(':');
  const selectorKind = selector.slice(0, separator);
  const selectorType = selector.slice(separator + 1);

  return (
    (selectorKind === '*' || selectorKind === kind) &&
    (selectorType === '*' || selectorType === type)
  );
}

/**
 * normalizes one selector or a selector list
 * @param selectors optional selector or list
 * @returns the selectors as a list
 */
export function listSelectors(
  selectors: NodeSelector | readonly NodeSelector[] | undefined,
): readonly NodeSelector[] {
  if (selectors === undefined) {
    return [];
  }

  return typeof selectors === 'string' ? [selectors] : selectors;
}

/**
 * resolves the default bounds of a content-model step
 * @param pattern selector or repetition
 * @returns selectors with explicit bounds
 */
export function resolvePattern(pattern: ChildPattern): ResolvedPattern {
  if (typeof pattern === 'string') {
    return { selectors: [pattern], min: 1, max: 1 };
  }

  return {
    selectors: listSelectors(pattern.node),
    min: pattern.min ?? 0,
    max: pattern.max ?? Infinity,
  };
}

/**
 * tells a Standard Schema validator apart from a per-attribute map
 * @param value attribute rule
 * @returns whether the value implements Standard Schema v1
 */
export function isStandardSchema(value: unknown): value is StandardSchemaV1 {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    '~standard' in value &&
    typeof (value as StandardSchemaV1)['~standard'] === 'object' &&
    typeof (value as StandardSchemaV1)['~standard'].validate === 'function'
  );
}

/**
 * creates a malformed-schema error
 * @param message what is wrong with the schema
 * @returns the error to throw
 */
export function invalid(message: string): ValidationError {
  return new ValidationError('MDCX_SCHEMA_INVALID', message);
}

/**
 * checks one selector's syntax
 * @param selector selector to check
 * @param where schema field holding the selector
 */
function checkSelector(selector: unknown, where: string): void {
  if (!isNodeSelector(selector)) {
    throw invalid(
      `Invalid selector ${JSON.stringify(selector)} in "${where}"; use "kind:type", where either side may be "*".`,
    );
  }
}

/**
 * checks one node rule's fields
 * @param selector selector the rule is registered under
 * @param rule rule to check
 */
function checkRule(selector: string, rule: NodeRule): void {
  // untyped callers can pass anything, so check the runtime value
  const value: unknown = rule;

  if (typeof value !== 'object' || value === null) {
    throw invalid(`The rule for "${selector}" must be an object.`);
  }

  if (
    rule.ref !== undefined &&
    typeof rule.ref !== 'boolean' &&
    !(rule.ref instanceof RegExp)
  ) {
    throw invalid(
      `The "ref" rule for "${selector}" must be a boolean or a RegExp.`,
    );
  }

  if (rule.attributes !== undefined && !isStandardSchema(rule.attributes)) {
    for (const [name, validator] of Object.entries(rule.attributes)) {
      if (!isStandardSchema(validator)) {
        throw invalid(
          `The validator for attribute "${name}" of "${selector}" must implement Standard Schema v1.`,
        );
      }
    }
  }

  for (const pattern of rule.children ?? []) {
    checkPattern(selector, pattern);
  }
}

/**
 * checks one content-model step
 * @param selector selector of the rule owning the content model
 * @param pattern content-model step
 */
function checkPattern(selector: string, pattern: ChildPattern): void {
  if (typeof pattern === 'string') {
    checkSelector(pattern, `${selector}.children`);

    return;
  }

  const { selectors, min, max } = resolvePattern(pattern);

  if (selectors.length === 0) {
    throw invalid(`A children step of "${selector}" names no selector.`);
  }

  for (const child of selectors) {
    checkSelector(child, `${selector}.children`);
  }

  const isCount = (value: number): boolean =>
    value === Infinity || (Number.isInteger(value) && value >= 0);

  if (!isCount(min) || !isCount(max) || min > max || min === Infinity) {
    throw invalid(
      `A children step of "${selector}" needs whole-number bounds with min <= max.`,
    );
  }
}

/**
 * checks whether a value is a well-formed `kind:type` selector
 * @param selector value to check
 * @returns whether the value is a selector
 */
export function isNodeSelector(selector: unknown): selector is NodeSelector {
  return typeof selector === 'string' && SELECTOR.test(selector);
}
