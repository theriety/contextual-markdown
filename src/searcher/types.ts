import type { Mdcx } from '#mdcx';

import type { NodeMatch, NodeQuery } from '#selector/types';

import type { MdcxRoot } from '#types';

/**
 * one document to search, named by the uri hits carry
 * @template A application namespaces the document may use
 */
export interface SearchSource<A extends string = string> {
  /** name written in each hit's `document` attribute and accepted before `#` in a cursor */
  readonly uri: string;
  /** document to search, wrapped or plain; never modified */
  readonly document: Mdcx<A> | MdcxRoot<A>;
}

/**
 * documents to search: one document, or documents named by uri
 * @template A application namespaces the documents may use
 */
export type SearchDocuments<A extends string = string> =
  | Mdcx<A>
  | MdcxRoot<A>
  | ReadonlyArray<SearchSource<A>>;

/**
 * what to find: a node query, or a test asked about every node
 * @template A application namespaces the documents may use
 */
export type SearchQuery<A extends string = string> =
  | NodeQuery
  | ((match: NodeMatch<A>) => boolean);

/** how much of the result to write */
export interface SearchOptions {
  /** most hits written; `count` still counts every hit */
  readonly limit?: number;
  /** ref of a node, or `uri#ref` among several documents; hits start after that node and everything inside it */
  readonly cursor?: string;
}
