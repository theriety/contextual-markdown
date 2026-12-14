import { isRecord } from '#tree/validation/record';
import { isNodeSelector } from '#validator/schema';

import { isRefersTo } from './references';
import { isTextCriterion } from './text';

import type { NodeQuery } from './types';

/** fields a node query may carry */
const QUERY_FIELDS = new Set([
  'node',
  'ref',
  'span',
  'where',
  'section',
  'row',
  'within',
  'axis',
  'text',
  'refersTo',
]);

/** neighbour relations a query may follow */
const AXES = new Set(['parent', 'children', 'siblings']);

/**
 * checks the runtime shape of a node query, which untyped callers may build from JSON
 * @param query value to check
 * @throws {TypeError} when the query has an unknown field or a malformed criterion
 */
export function checkQuery(query: unknown): asserts query is NodeQuery {
  if (!isRecord(query)) {
    throw new TypeError('A node query must be an object.');
  }

  for (const field of Object.keys(query)) {
    if (!QUERY_FIELDS.has(field)) {
      throw new TypeError(`Unknown node query field "${field}".`);
    }
  }

  const { node, ref, span, where, section, row, within, axis, text, refersTo } =
    query;

  checkList('node', node, isNodeSelector);
  checkList('ref', ref, isString);
  checkList('row', row, isString);
  checkList('section', section, isSectionSelector);
  checkList('axis', axis, (item) => typeof item === 'string' && AXES.has(item));

  if (span !== undefined && !isSpan(span)) {
    throw new TypeError(
      'Invalid "span" in a node query; use { from, to } references.',
    );
  }

  if (where !== undefined) {
    checkWhere(where);
  }

  if (text !== undefined && !isTextCriterion(text)) {
    throw new TypeError(
      'Invalid "text" in a node query; use a nonempty string, a regular expression, a nonempty list of these, or { pattern, ignoreCase?, wholeWord? }.',
    );
  }

  if (refersTo !== undefined && !isRefersTo(refersTo)) {
    throw new TypeError(
      'Invalid "refersTo" in a node query; use a ref or { ref, document?, attributes? }.',
    );
  }

  if (within !== undefined) {
    checkQuery(within);
  }
}

/**
 * checks an optional criterion given as one item or a list of items
 * @param field query field holding the criterion
 * @param value criterion to check
 * @param isItem accepts one well-formed item
 * @throws {TypeError} when any item is malformed
 */
function checkList(
  field: string,
  value: unknown,
  isItem: (item: unknown) => boolean,
): void {
  if (
    value !== undefined &&
    !(Array.isArray(value) ? value : [value]).every(isItem)
  ) {
    throw new TypeError(`Invalid "${field}" in a node query.`);
  }
}

/**
 * checks attribute conditions
 * @param where conditions keyed by attribute name
 * @throws {TypeError} when the conditions are not a mapping or one is malformed
 */
function checkWhere(where: unknown): void {
  if (!isRecord(where)) {
    throw new TypeError('Invalid "where" in a node query; use a mapping.');
  }

  for (const [name, condition] of Object.entries(where)) {
    if (!isCondition(condition)) {
      throw new TypeError(
        `Invalid condition for attribute "${name}" in a node query; use a scalar, a function, or exactly one of equals, in, includes, exists, matches, or not.`,
      );
    }
  }
}

/**
 * checks one attribute condition
 * @param condition value to check
 * @returns whether the value is a scalar, a function, or a single well-formed operator
 */
function isCondition(condition: unknown): boolean {
  if (
    condition === null ||
    ['string', 'number', 'boolean', 'function'].includes(typeof condition)
  ) {
    return true;
  }

  if (!isRecord(condition)) {
    return false;
  }

  const [operation, ...others] = Object.entries(condition);

  if (operation === undefined || others.length > 0) {
    return false;
  }

  const [operator, operand] = operation;

  switch (operator) {
    case 'equals':
    case 'includes':
      return operand !== undefined;
    case 'in':
      return Array.isArray(operand);
    case 'exists':
      return typeof operand === 'boolean';
    case 'matches':
      return isTextCriterion(operand);
    case 'not':
      return isCondition(operand);
    default:
      return false;
  }
}

/**
 * checks a section selector
 * @param selector value to check
 * @returns whether the value is a heading text or a nonempty heading path
 */
function isSectionSelector(selector: unknown): boolean {
  return (
    typeof selector === 'string' ||
    (isRecord(selector) &&
      Object.keys(selector).length === 1 &&
      Array.isArray(selector.path) &&
      selector.path.length > 0 &&
      selector.path.every(isString))
  );
}

/**
 * checks a sibling span
 * @param span value to check
 * @returns whether the value holds exactly the `from` and `to` references
 */
function isSpan(span: unknown): boolean {
  return (
    isRecord(span) &&
    Object.keys(span).length === 2 &&
    isString(span.from) &&
    isString(span.to)
  );
}

/**
 * checks for a string
 * @param value value to check
 * @returns whether the value is a string
 */
function isString(value: unknown): value is string {
  return typeof value === 'string';
}
