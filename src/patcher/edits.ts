import { isPatchContent } from './layout';
import { checkAttributeKey } from './mapping';

import type { PatchEdit } from './types';

/** edit actions `patch` applies */
const ACTIONS = new Set([
  'replace',
  'remove',
  'insert',
  'setAttribute',
  'deleteAttribute',
  'replaceText',
]);

/** insert positions `patch` accepts */
const POSITIONS = new Set(['before', 'after', 'first', 'last']);

/**
 * checks the shape of one edit, which may come from untyped callers
 * @param value edit to check
 * @throws {TypeError} when the action, target, position, content, key, value or text is malformed
 */
export function checkEdit(value: unknown): asserts value is PatchEdit {
  const edit = toRecord(value);
  const { action } = edit;

  if (typeof action !== 'string' || !ACTIONS.has(action)) {
    throw new TypeError(
      `A patch edit needs an action among ${[...ACTIONS].join(', ')}.`,
    );
  }

  checkTarget(edit.target);

  switch (action) {
    case 'insert':
      checkPosition(edit.position);
      checkContent(edit.content);
      break;
    case 'replace':
      checkContent(edit.content);
      break;
    case 'setAttribute':
      checkAttributeKey(edit.key);
      checkValue(edit.value);
      break;
    case 'deleteAttribute':
      checkAttributeKey(edit.key);
      break;
    case 'replaceText':
      checkText(edit.search, edit.replacement);
      break;
    default:
  }
}

/**
 * checks that a target is a query, or a match carrying what proves it current
 * @param target target of an edit
 * @throws {TypeError} when the target is not an object, or a match has neither its node nor its extent
 */
function checkTarget(target: unknown): void {
  if (typeof target !== 'object' || target === null) {
    throw new TypeError('A patch edit needs a target match or query.');
  }

  const match = toRecord(target);

  if (
    'path' in match &&
    match.node === undefined &&
    match.range === undefined
  ) {
    throw new TypeError(
      'A patch target match needs its node or range to be checked against the source.',
    );
  }
}

/**
 * checks an insert position
 * @param position position of an insert edit
 * @throws {TypeError} when the position is not a known one
 */
function checkPosition(position: unknown): void {
  if (typeof position !== 'string' || !POSITIONS.has(position)) {
    throw new TypeError(
      `An insert position must be one of ${[...POSITIONS].join(', ')}.`,
    );
  }
}

/**
 * checks replacement or inserted content
 * @param content content of an edit
 * @throws {TypeError} when the content is neither source text nor nodes, or is blank text or no nodes
 */
function checkContent(content: unknown): void {
  if (!isPatchContent(content)) {
    throw new TypeError('Patch content must be source text or nodes.');
  }

  if (typeof content === 'string' ? content.trim() === '' : isEmpty(content)) {
    throw new TypeError(
      'Patch content must not be blank text or an empty list; remove the target instead.',
    );
  }
}

/**
 * checks whether node content lists no node
 * @param content one node or a list of nodes
 * @returns whether it is an empty list
 */
function isEmpty(content: unknown): boolean {
  return Array.isArray(content) && content.length === 0;
}

/**
 * checks an attribute value
 * @param value value of a set edit
 * @throws {TypeError} when the value is not JSON
 */
function checkValue(value: unknown): void {
  if (!isJsonValue(value, new Set())) {
    throw new TypeError(
      'An attribute value must be JSON: finite numbers with safe integers, strings, booleans, null, arrays and plain objects; delete the attribute instead of setting undefined.',
    );
  }
}

/**
 * checks the texts of a replaceText edit
 * @param search text to find
 * @param replacement text to write instead
 * @throws {TypeError} when the search text is empty or either is not a string
 */
function checkText(search: unknown, replacement: unknown): void {
  if (typeof search !== 'string' || search === '') {
    throw new TypeError('The text to replace must be a nonempty string.');
  }

  if (typeof replacement !== 'string') {
    throw new TypeError('The replacement text must be a string.');
  }
}

/**
 * checks that a value survives a JSON round trip unchanged
 * @param value value to check
 * @param ancestors containers enclosing the value, to refuse cycles
 * @returns whether the value is JSON
 */
function isJsonValue(value: unknown, ancestors: ReadonlySet<object>): boolean {
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return true;
    case 'number':
      // the parser reads integers back only within the safe range
      return Number.isInteger(value)
        ? Number.isSafeInteger(value)
        : Number.isFinite(value);
    case 'object': {
      if (value === null) {
        return true;
      }

      const prototype: unknown = Object.getPrototypeOf(value);

      // a sparse array has holes JSON writes as null
      const isSparse =
        Array.isArray(value) && Object.keys(value).length !== value.length;

      if (
        isSparse ||
        ancestors.has(value) ||
        !(
          Array.isArray(value) ||
          prototype === Object.prototype ||
          prototype === null
        )
      ) {
        return false;
      }

      const enclosing = new Set([...ancestors, value]);

      return Object.values(value).every((item) => isJsonValue(item, enclosing));
    }
    default:
      return false;
  }
}

/**
 * reads the own fields of a value, which may not be an object
 * @param value value to read
 * @returns its enumerable own fields, or none
 */
function toRecord(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null ? { ...value } : {};
}
