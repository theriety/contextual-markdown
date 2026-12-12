import type { Attributes, JsonValue, ReadonlyJsonValue } from '#types';

import type { AttributeCondition } from './types';

/** JSON values without structure */
type ScalarJsonValue = null | boolean | number | string;

/** an attribute value found on a node */
interface Found {
  value: JsonValue;
}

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
  if (condition === null || typeof condition !== 'object') {
    return found?.value === condition;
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
