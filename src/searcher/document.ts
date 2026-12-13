import { getChildren } from '#tree';

import type { JsonValue, MdcxNode, MdcxRoot } from '#types';

import type { Hit } from './hits';

/**
 * writes hits as an MDCX hits document: front matter counting the hits and
 * repeating the query, then one `mdcx:hit` block per hit written
 * @param hits every hit after the cursor, in result order
 * @param query query searched for, or a predicate, which is not repeated
 * @param limit how many hits to write, every hit when absent
 * @returns the hits document's root
 */
export function createHitsRoot(
  hits: readonly Hit[],
  query: unknown,
  limit: number | undefined,
): MdcxRoot<string> {
  const shown = Math.min(limit ?? hits.length, hits.length);
  const projected = typeof query === 'function' ? undefined : project(query);

  return {
    type: 'hits',
    kind: 'mdcx',
    form: 'document',
    attributes: {
      count: hits.length,
      shown,
      ...(projected !== undefined && { query: projected }),
    },
    children: dropRepeatedRefs(hits.slice(0, shown).map(({ node }) => node)),
  } as MdcxRoot<string>;
}

/**
 * leaves out each ref an earlier node in the result already carries, since a
 * hit's copy can hold another hit's node and documents can share refs
 * @param hits hit blocks in result order
 * @returns the hit blocks, each ref carried once per namespace
 */
function dropRepeatedRefs(
  hits: ReadonlyArray<MdcxNode<string>>,
): Array<MdcxNode<string>> {
  const written = new Set<string>();

  /**
   * copies a node, leaving out a ref already written
   * @param node node to copy
   * @returns the node, or a copy without its repeated ref
   */
  const visit = (node: MdcxNode<string>): MdcxNode<string> => {
    const { ref, ...fields } = node;
    const identity = JSON.stringify([node.kind ?? 'common', ref]);
    const isRepeated = ref !== undefined && written.has(identity);

    written.add(identity);

    return {
      ...(isRepeated ? fields : node),
      ...('children' in node && { children: getChildren(node).map(visit) }),
    } as MdcxNode<string>;
  };

  return hits.map(visit);
}

/**
 * writes a query as JSON for the front matter: patterns as their source and
 * function conditions left out
 * @param value query or part of one
 * @returns the JSON form, or undefined for a function
 */
function project(value: unknown): JsonValue | undefined {
  if (value instanceof RegExp) {
    return String(value);
  }

  if (Array.isArray(value)) {
    // query lists hold selectors, refs, patterns and JSON values, never functions
    return value.map(project) as JsonValue[];
  }

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, item]) => {
        const projected = project(item);

        return projected === undefined ? [] : [[key, projected] as const];
      }),
    );
  }

  return typeof value === 'function' ? undefined : (value as JsonValue);
}
