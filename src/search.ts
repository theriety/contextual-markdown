import { Mdcx } from '#mdcx';

import { listAfterCursor } from '#searcher/cursor';
import { createHitsRoot } from '#searcher/document';
import { listHits } from '#searcher/hits';
import { checkOptions } from '#searcher/options';
import { listSources } from '#searcher/sources';
import { indexDocument } from '#selector/matcher';
import { checkQuery } from '#selector/query';

import type { Searched } from '#searcher/cursor';
import type {
  SearchDocuments,
  SearchOptions,
  SearchQuery,
} from '#searcher/types';

import type { MdcxRoot } from '#types';

/**
 * finds nodes across documents and writes them as an MDCX hits document: one
 * `mdcx:hit` block per hit, with each text occurrence marked
 * @param documents document to search, or documents named by uri; never modified
 * @param query node query, or a test asked about every node
 * @param options how many hits to write and where to start
 * @returns a hits document whose front matter counts every hit after the cursor
 * @throws {TypeError} when the documents, query or options are malformed
 * @throws {RangeError} when the limit is not a whole number, the cursor names no node or several places, or a span end is ambiguous
 */
export function search<A extends string>(
  documents: SearchDocuments<A>,
  query: SearchQuery<A>,
  options: SearchOptions = {},
): Mdcx<A | 'mdcx'> {
  if (typeof query !== 'function') {
    checkQuery(query);
  }

  checkOptions(options);

  const searched = listSources(documents).map(({ uri, root }): Searched => {
    const index = indexDocument(root);

    return { uri, index, hits: listHits(index, query as SearchQuery, uri) };
  });
  const hits = listAfterCursor(searched, options.cursor);

  return new Mdcx<A | 'mdcx'>(
    createHitsRoot(hits, query, options.limit) as MdcxRoot<A | 'mdcx'>,
  );
}
