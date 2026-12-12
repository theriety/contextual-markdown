import { decodeString } from '#syntax/inline/literals';

import { validateTree } from './validation';

import type { JsonValue, MdcxNode, MdcxRoot } from '#types';

/** version of the projection below; bump it on any change to `normalizeNode` output so stored hashes are detectably stale */
export const CANONICAL_VERSION = 'c1';

const NULL_FIELDS = new Set([
  'title',
  'label',
  'alt',
  'lang',
  'meta',
  'checked',
  'align',
  'start',
]);

const FALSE_FIELDS = new Set(['spread', 'ordered']);

/**
 * creates the semantic projection used by comparisons
 * @param root canonical document
 * @returns normalized semantic JSON
 */
export function normalize(root: MdcxRoot<string>): JsonValue {
  validateTree(root);

  return normalizeNode(root);
}

/**
 * projects an already validated node without source metadata
 * @param node checked canonical node
 * @returns semantic node projection
 */
export function normalizeNode(
  node: MdcxNode<string>,
): Record<string, JsonValue> {
  const result: Record<string, JsonValue> = {};

  for (const [key, value] of Object.entries(getSemanticFields(node)).sort(
    ([left], [right]) => compareKeys(left, right),
  )) {
    if (
      value === undefined ||
      shouldOmitField(key, value) ||
      isAssociationDefault(node, key, value)
    ) {
      continue;
    }

    if (key === 'start' && node.type === 'list' && value === 1) {
      continue;
    }

    result[key] = projectValue(value);
  }

  if ('children' in node) {
    result.children = normalizeChildren(node.children);
  }

  return result;
}

/**
 * removes only documented optional field defaults
 * @param key semantic field name
 * @param value semantic field value
 * @returns whether the field is omitted in the projection
 */
function shouldOmitField(key: string, value: JsonValue): boolean {
  return (
    (key === 'kind' && value === 'common') ||
    (NULL_FIELDS.has(key) && value === null) ||
    (key === 'align' &&
      Array.isArray(value) &&
      value.every((item) => item === null)) ||
    (FALSE_FIELDS.has(key) && (value === null || value === false)) ||
    (key === 'attributes' &&
      typeof value === 'object' &&
      value !== null &&
      Object.keys(value).length === 0)
  );
}

/**
 * merges adjacent undecorated text after projecting child occurrences
 * @param nodes checked child occurrences
 * @returns normalized ordered children
 */
function normalizeChildren(
  nodes: ReadonlyArray<MdcxNode<string>>,
): JsonValue[] {
  const children: Array<Record<string, JsonValue>> = [];

  for (const child of nodes) {
    const projected = normalizeNode(child);
    const previous = children.at(-1);

    if (isBareText(projected) && projected.value === '') {
      continue;
    }

    if (previous && isBareText(previous) && isBareText(projected)) {
      previous.value += projected.value;
    } else {
      children.push(projected);
    }
  }

  return children;
}

/**
 * recognizes text eligible for semantic coalescing
 * @param node projected node
 * @returns whether no persistent metadata decorates the text
 */
function isBareText(
  node: Record<string, JsonValue>,
): node is Record<string, JsonValue> & { type: 'text'; value: string } {
  return (
    typeof node.value === 'string' &&
    node.type === 'text' &&
    Object.keys(node).every((key) => key === 'type' || key === 'value')
  );
}

/**
 * preserves JSON values while sorting mapping keys
 * @param value validated semantic value
 * @returns JSON semantic value
 */
function projectValue(value: JsonValue): JsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (typeof value === 'number') {
    return Object.is(value, -0) ? 0 : value;
  }

  return Array.isArray(value)
    ? value.map(projectValue)
    : Object.fromEntries(
        Object.entries(value)
          .sort(([left], [right]) => compareKeys(left, right))
          .map(([key, item]) => [key, projectValue(item)]),
      );
}

/**
 * compares keys by UTF-16 code-unit order
 * @param left first key
 * @param right second key
 * @returns deterministic ordering
 */
function compareKeys(left: string, right: string): number {
  return Number(left > right) - Number(left < right);
}

/**
 * omits only default textual alternatives and association labels
 * @param node checked semantic node
 * @param key current semantic field
 * @param value current semantic value
 * @returns whether the field equals its canonical fallback
 */
function isAssociationDefault(
  node: MdcxNode<string>,
  key: string,
  value: unknown,
): boolean {
  return key === 'alt' && value === ''
    ? node.type === 'image' || node.type === 'imageReference'
    : key === 'label' &&
        'identifier' in node &&
        value === decodeString(node.identifier);
}

/**
 * extracts only literal fields while the caller handles structural children
 * @param node checked canonical node
 * @returns typed semantic fields without processing metadata
 */
function getSemanticFields(
  node: MdcxNode<string>,
): Record<string, JsonValue | undefined> {
  const { range: _range, data: _data, ...fields } = node;

  if ('children' in fields) {
    const { children: _children, ...literals } = fields;

    return literals;
  }

  return fields;
}
