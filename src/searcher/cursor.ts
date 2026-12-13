import { readPosition } from './position';

import type { DocumentIndex } from '#selector/matcher';
import type { IndexedNode } from '#selector/types';

import type { Hit } from './hits';
import type { Reading } from './position';

/** one searched document with its hits */
export interface Searched {
  /** name written in each hit, absent for a single document */
  readonly uri?: string;
  /** the document's node occurrences and carried refs */
  readonly index: DocumentIndex;
  /** the document's hits in document order */
  readonly hits: readonly Hit[];
}

/** where a cursor points */
interface CursorTarget {
  /** position of the document among those searched */
  readonly position: number;
  /** node the cursor names */
  readonly entry: IndexedNode;
  /** hits of the document holding the node */
  readonly hits: readonly Hit[];
  /** attribute of that node the cursor names */
  readonly attribute?: string;
}

/**
 * keeps the hits after the position a cursor names: after a node and
 * everything inside it, or after an attribute's hit
 * @param searched searched documents in order
 * @param cursor ref or position, optionally after `uri#` or `#`
 * @returns the kept hits in order
 * @throws {RangeError} when the cursor names no node or attribute, or several places
 */
export function listAfterCursor(
  searched: readonly Searched[],
  cursor: string | undefined,
): Hit[] {
  if (cursor === undefined) {
    return searched.flatMap(({ hits }) => hits);
  }

  const { position, entry, attribute, hits } = findCursor(searched, cursor);
  const field = hits.findIndex(
    (hit) => hit.order === entry.order && hit.field === attribute,
  );
  const kept =
    attribute === undefined
      ? hits.filter(({ order }) => order > findLastDescendant(entry).order)
      : field === -1
        ? hits.filter(({ order }) => order > entry.order)
        : hits.slice(field + 1);

  return [...kept, ...searched.slice(position + 1).flatMap(({ hits }) => hits)];
}

/**
 * resolves a cursor to one node, and an attribute when it names one; a cursor
 * that reads several ways must name exactly one place
 * @param searched searched documents in order
 * @param cursor ref or position, optionally after `uri#` or `#`
 * @returns the document, node and attribute
 * @throws {RangeError} when the cursor names no node or attribute, or several places
 */
function findCursor(
  searched: readonly Searched[],
  cursor: string,
): CursorTarget {
  const targets = splitCursor(searched, cursor).flatMap(({ uri, name }) =>
    readName(name).flatMap(({ matches, attribute }) =>
      searched.flatMap(({ uri: own, index, hits }, position) =>
        uri === undefined || own === uri
          ? index.entries
              .filter(
                (entry) =>
                  matches(entry) &&
                  (attribute === undefined ||
                    Object.hasOwn(entry.node.attributes ?? {}, attribute)),
              )
              .map((entry) => ({ position, entry, hits, attribute }))
          : [],
      ),
    ),
  );
  const [named, ...others] = targets;

  if (named === undefined) {
    throw new RangeError(
      `Search cursor "${cursor}" names no node or attribute.`,
    );
  }

  if (others.length > 0) {
    throw new RangeError(
      `Search cursor "${cursor}" names ${targets.length} places; name its document as uri#ref, or use a ref only one node carries.`,
    );
  }

  return named;
}

/**
 * lists the ways a cursor splits into a document and a name: after each `#`
 * ending a searched document's uri, after a leading `#`, and whole
 * @param searched searched documents
 * @param cursor ref or position, optionally after `uri#` or `#`
 * @returns each document uri, absent for every document, with the name after it
 */
function splitCursor(
  searched: readonly Searched[],
  cursor: string,
): Array<{ uri?: string; name: string }> {
  const uris = new Set(searched.map(({ uri }) => uri));
  const named = [...cursor.matchAll(/#/gu)]
    .map(({ index: separator }) => ({
      uri: cursor.slice(0, separator),
      name: cursor.slice(separator + 1),
    }))
    .filter(({ uri }) => uri !== '' && uris.has(uri));

  return [
    ...named,
    ...(cursor.startsWith('#') ? [{ name: cursor.slice(1) }] : []),
    { name: cursor },
  ];
}

/**
 * lists the ways a name reads as a node and attribute: a ref such as `T1`, or
 * a position such as `/3/1`, then `/` and an attribute name
 * @param name cursor without its document
 * @returns each reading
 */
function readName(name: string): Reading[] {
  if (!name.startsWith('/')) {
    const slash = name.indexOf('/');
    const ref = slash === -1 ? name : name.slice(0, slash);

    return [
      {
        matches: ({ node }) => node.ref === ref,
        ...(slash !== -1 && { attribute: name.slice(slash + 1) }),
      },
    ];
  }

  return readPosition(name);
}

/**
 * finds the last node inside a node in document order
 * @param entry node occurrence
 * @returns its last descendant, or the node itself when it has none
 */
function findLastDescendant(entry: IndexedNode): IndexedNode {
  const last = entry.children.at(-1);

  return last === undefined ? entry : findLastDescendant(last);
}
