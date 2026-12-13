import { compileText } from './text';

import type { Attributes, JsonValue, ReadonlyJsonValue } from '#types';

import type { TextFinder } from './text';
import type { AttributeCondition, TextCondition } from './types';

/** JSON values without structure */
type ScalarJsonValue = null | boolean | number | string;

/** an attribute value found on a node */
interface Found {
  value: JsonValue;
}

/** what joins the strings of an array attribute into one text */
export const ATTRIBUTE_SEPARATOR = ', ';

/** finders compiled once per text condition */
const finders = new WeakMap<TextCondition, TextFinder>();

/**
 * checks node attributes against every condition
 * @param attributes the node's attributes, if any
 * @param where conditions keyed by attribute name
 * @returns whether all conditions hold
 */
export function matchesAttributes(
  attributes: Attributes | undefined,
  where: Readonly<Record<string, AttributeCondition>>,
): boolean {
  return Object.entries(where).every(([name, condition]) =>
    matchesCondition(
      attributes !== undefined && Object.hasOwn(attributes, name)
        ? { value: attributes[name] as JsonValue }
        : undefined,
      condition,
    ),
  );
}

/**
 * checks one attribute against one condition
 * @param found the attribute value, or undefined when the attribute is absent
 * @param condition condition to check
 * @returns whether the condition holds
 */
function matchesCondition(
  found: Found | undefined,
  condition: AttributeCondition,
): boolean {
  if (typeof condition === 'function') {
    return condition(found?.value);
  }

  if (condition === null || typeof condition !== 'object') {
    return found?.value === condition;
  }

  if ('matches' in condition) {
    return findAttributeText(found?.value, condition).length > 0;
  }

  if ('equals' in condition) {
    return found !== undefined && isJsonEqual(found.value, condition.equals);
  }

  if ('in' in condition) {
    return (
      found !== undefined &&
      condition.in.some((value) => isJsonEqual(found.value, value))
    );
  }

  if ('includes' in condition) {
    return (
      Array.isArray(found?.value) &&
      found.value.some((value) => isJsonEqual(value, condition.includes))
    );
  }

  return 'exists' in condition
    ? (found !== undefined) === condition.exists
    : !matchesCondition(found, condition.not);
}

/**
 * compares JSON values structurally, ignoring key order and object prototypes,
 * which differ between parsed attribute mappings and their JSON clones
 * @param left first value
 * @param right second value
 * @returns whether the values are equal
 */
function isJsonEqual(
  left: ReadonlyJsonValue,
  right: ReadonlyJsonValue,
): boolean {
  return typeof left !== 'object' || left === null
    ? left === right
    : typeof right === 'object' &&
        right !== null &&
        Array.isArray(left) === Array.isArray(right) &&
        haveEqualEntries(left, right);
}

/**
 * compares the own entries of two arrays or two mappings
 * @param left first container
 * @param right second container
 * @returns whether both hold the same keys with equal values
 */
function haveEqualEntries(
  left: Exclude<ReadonlyJsonValue, ScalarJsonValue>,
  right: Exclude<ReadonlyJsonValue, ScalarJsonValue>,
): boolean {
  const entries = Object.entries(left);
  const others = new Map(Object.entries(right));

  return (
    entries.length === others.size &&
    entries.every(([key, value]) => {
      const other = others.get(key);

      return other !== undefined && isJsonEqual(value, other);
    })
  );
}

/**
 * finds a text condition's occurrences in an attribute value, matching each
 * string on its own
 * @param value the attribute value, or undefined when the attribute is absent
 * @param condition pattern to find, with its options
 * @returns occurrences, offset into the value's strings joined by `, `
 */
export function findAttributeText(
  value: ReadonlyJsonValue | undefined,
  condition: TextCondition,
): ReturnType<TextFinder> {
  const find = getFinder(condition);
  let offset = 0;

  return listAttributeStrings(value).flatMap((text) => {
    const start = offset;

    offset += text.length + ATTRIBUTE_SEPARATOR.length;

    return find(text).map((occurrence) => ({
      ...occurrence,
      start: occurrence.start + start,
      end: occurrence.end + start,
    }));
  });
}

/**
 * lists the strings an attribute value holds, itself or as array elements
 * @param value the attribute value, or undefined when the attribute is absent
 * @returns the strings in order
 */
export function listAttributeStrings(
  value: ReadonlyJsonValue | undefined,
): string[] {
  return (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === 'string',
  );
}

/**
 * compiles a text condition once
 * @param condition text condition
 * @returns its finder
 */
function getFinder(condition: TextCondition): TextFinder {
  const cached = finders.get(condition);

  if (cached !== undefined) {
    return cached;
  }

  const finder = compileText(condition.matches);

  finders.set(condition, finder);

  return finder;
}
