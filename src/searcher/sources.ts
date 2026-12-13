import { toRoot } from '#mdcx';
import { isRecord } from '#tree/validation/record';

import type { Mdcx } from '#mdcx';

import type { MdcxRoot } from '#types';

import type { SearchDocuments, SearchSource } from './types';

/**
 * reads the documents to search
 * @param documents one document, or documents named by uri
 * @returns each document tree with its uri
 * @throws {TypeError} when an entry is not an object with a string uri and a document, or its uri is empty or repeated
 */
export function listSources<A extends string>(
  documents: SearchDocuments<A>,
): Array<{ uri?: string; root: MdcxRoot<A> }> {
  if (!isSourceList(documents)) {
    return [{ root: toRoot(documents) }];
  }

  const uris = new Set<string>();

  return documents.map((source: unknown, position) => {
    if (
      !isRecord(source) ||
      typeof source.uri !== 'string' ||
      typeof source.document !== 'object' ||
      source.document === null
    ) {
      throw new TypeError(
        `Search document ${position} must be an object with a string uri and a document.`,
      );
    }

    if (source.uri === '' || uris.has(source.uri)) {
      throw new TypeError(
        `Search document ${position} needs a uri no other document has, not "${source.uri}".`,
      );
    }

    uris.add(source.uri);

    return {
      uri: source.uri,
      root: toRoot(source.document as Mdcx<A> | MdcxRoot<A>),
    };
  });
}

/**
 * checks whether the documents are a list of named documents
 * @param documents one document, or documents named by uri
 * @returns whether they are a list
 */
function isSourceList<A extends string>(
  documents: SearchDocuments<A>,
): documents is ReadonlyArray<SearchSource<A>> {
  return Array.isArray(documents);
}
