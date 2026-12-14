import { isRecord } from '#tree/validation/record';

import type { SearchOptions } from './types';

/** options `search` accepts */
const OPTION_FIELDS = new Set(['limit', 'cursor']);

/**
 * checks search options
 * @param options value to check
 * @throws {TypeError} when the options are not an object, have an unknown field, or a field of the wrong type
 * @throws {RangeError} when the limit is negative or fractional
 */
export function checkOptions(
  options: unknown,
): asserts options is SearchOptions {
  if (!isRecord(options)) {
    throw new TypeError('Search options must be an object.');
  }

  for (const field of Object.keys(options)) {
    if (!OPTION_FIELDS.has(field)) {
      throw new TypeError(`Unknown search option "${field}".`);
    }
  }

  const { limit, cursor } = options;

  if (limit !== undefined && typeof limit !== 'number') {
    throw new TypeError('A search limit must be a number.');
  }

  if (limit !== undefined && (!Number.isInteger(limit) || limit < 0)) {
    throw new RangeError(
      `A search limit must be a whole number, not ${String(limit)}.`,
    );
  }

  if (cursor !== undefined && typeof cursor !== 'string') {
    throw new TypeError('A search cursor must be a string.');
  }
}
