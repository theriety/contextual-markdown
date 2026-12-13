import { toRoot } from '#mdcx';

import { findMatches, indexDocument, toMatch } from '#selector/matcher';
import { checkQuery } from '#selector/query';

import type { Mdcx } from '#mdcx';

import type { NodeMatch, NodeQuery } from '#selector/types';

import type { MdcxRoot } from '#types';

/**
 * selects nodes by type, reference, span, attributes, section, row, scope, text and the refs they point at
 * @param document document to query, wrapped or plain; never modified
 * @param query node-level criteria, all of which must hold
 * @returns read-only matches with paths, source ranges and references, unique and in document order
 * @throws {TypeError} when the query is malformed
 * @throws {RangeError} when a span end is ambiguous, ends are not siblings, or the end precedes the start
 */
export function select<A extends string>(
  document: Mdcx<A> | MdcxRoot<A>,
  query: NodeQuery,
): Array<NodeMatch<A>> {
  checkQuery(query);

  const index = indexDocument(toRoot(document));

  return findMatches(index, query).map((entry) => toMatch<A>(entry, index));
}
