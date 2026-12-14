import {
  ATTRIBUTE_SEPARATOR,
  findAttributeText,
  listAttributeStrings,
} from '#selector/attributes';
import { findMatches, toMatch } from '#selector/matcher';
import { findReferencesTo } from '#selector/references';
import { compileText, isTextBlock } from '#selector/text';
import { getChildren, isNativeNode } from '#tree';

import { markText } from './marks';
import { toPosition } from './position';

import type { DocumentIndex } from '#selector/matcher';
import type { TextFinder } from '#selector/text';
import type { IndexedNode, NodeQuery } from '#selector/types';

import type { JsonValue, MdcxNode } from '#types';

import type { SearchQuery } from './types';

/** one hit block, placed in its document */
export interface Hit {
  /** preorder index of the node the hit describes */
  readonly order: number;
  /** attribute a field hit names */
  readonly field?: string;
  /** `mdcx:hit` block */
  readonly node: MdcxNode<string>;
}

/** an attribute a hit names, with the content to write under it */
interface Field {
  /** attribute name */
  readonly name: string;
  /** marked attribute text, absent for a reference */
  readonly body?: MdcxNode<string>;
}

/** what describing a matched node needs */
interface Scan {
  /** the document's carried refs */
  readonly index: DocumentIndex;
  /** attribute criteria to describe as fields; none when hits are neighbours */
  readonly fields: Pick<NodeQuery, 'where' | 'refersTo'>;
  /** finder of the text to mark, when the query has text */
  readonly find?: TextFinder;
  /** name of the document */
  readonly uri?: string;
}

/** what a block hit copies */
interface Body {
  /** content copied from the document */
  readonly node?: MdcxNode<string>;
  /** row and column of a table cell */
  readonly cell?: readonly [number, number];
}

/**
 * lists the hits of a query in one document
 * @param index the document's node occurrences and carried refs
 * @param query node query, or a test asked about every node
 * @param uri name of the document, written in each hit
 * @returns unique hits in document order
 */
export function listHits(
  index: DocumentIndex,
  query: SearchQuery,
  uri?: string,
): Hit[] {
  const entries =
    typeof query === 'function'
      ? index.entries.filter((entry) => query(toMatch(entry, index)))
      : findMatches(index, query);
  const { text, where, refersTo, axis }: NodeQuery =
    typeof query === 'function' ? {} : query;
  const scan: Scan = {
    index,
    // neighbours on an axis did not match the attribute criteria themselves
    fields: axis === undefined ? { where, refersTo } : {},
    find: text === undefined ? undefined : compileText(text),
    uri,
  };
  const hits = new Map<string, Hit>();

  for (const entry of entries) {
    for (const [key, hit] of describeEntry(entry, scan)) {
      if (!hits.has(key)) {
        hits.set(key, hit);
      }
    }
  }

  // a node's field hits come before its block hit, so a cursor naming the
  // node resumes after both
  return [...hits.values()].sort(
    (left, right) =>
      left.order - right.order ||
      Number(left.field === undefined) - Number(right.field === undefined),
  );
}

/**
 * describes one matched node as hits: one for the block holding it, one per
 * attribute the query matched in it
 * @param entry matched node occurrence
 * @param scan the document, criteria and finder in use
 * @returns hits keyed by what they describe
 */
function describeEntry(entry: IndexedNode, scan: Scan): Array<[string, Hit]> {
  const { index, fields: criteria, find, uri } = scan;
  const references =
    criteria.refersTo === undefined
      ? []
      : findReferencesTo(entry.node, index.carried, criteria.refersTo);
  const fields: Field[] = [
    ...listTextFields(entry.node, criteria.where),
    ...references.flatMap(({ attribute }) =>
      attribute === undefined ? [] : { name: attribute },
    ),
  ];
  const isBlock =
    fields.length === 0 ||
    find !== undefined ||
    references.some(({ via }) => via === 'link');
  const target = findTarget(entry);
  const block: Array<[string, Hit]> = isBlock
    ? [
        [
          `${target.order}:`,
          {
            order: target.order,
            node: createHit({ uri, at: target }, copyBody(target, find)),
          },
        ],
      ]
    : [];

  return [
    ...block,
    ...fields.map(({ name, body }): [string, Hit] => [
      `${entry.order}:${name}`,
      {
        order: entry.order,
        field: name,
        node: createHit({ uri, at: entry, field: name }, { node: body }),
      },
    ]),
  ];
}

/**
 * lists the attributes whose text a query matched
 * @param node matched node, which meets every condition
 * @param where attribute conditions of the query
 * @returns each attribute with its value written as marked text
 */
function listTextFields(
  node: MdcxNode<string>,
  where: NodeQuery['where'],
): Field[] {
  return Object.entries(where ?? {}).flatMap(([name, condition]) => {
    if (
      typeof condition !== 'object' ||
      condition === null ||
      !('matches' in condition)
    ) {
      return [];
    }

    const value = node.attributes?.[name];
    const occurrences = findAttributeText(value, condition);
    const text = listAttributeStrings(value).join(ATTRIBUTE_SEPARATOR);

    return {
      name,
      body: markText(
        { type: 'paragraph', children: [{ type: 'text', value: text }] },
        () => occurrences,
      ),
    };
  });
}

/**
 * finds the nearest ref at or above a node
 * @param entry node occurrence
 * @returns the ref, or undefined when no node on the way to the root has one
 */
function findSource(entry: IndexedNode): string | undefined {
  for (let at: IndexedNode | undefined = entry; at; at = at.parent) {
    if (at.node.ref !== undefined) {
      return at.node.ref;
    }
  }

  return undefined;
}

/**
 * finds the block a hit copies: the text block holding an inline node, else
 * the node itself
 * @param entry matched node occurrence
 * @returns the occurrence to copy
 */
function findTarget(entry: IndexedNode): IndexedNode {
  for (let at = entry.parent; at; at = at.parent) {
    if (isTextBlock(at.node)) {
      return at;
    }
  }

  return entry;
}

/**
 * copies a block for a hit: a table cell as a paragraph, a list item or
 * table row inside a copy of its list or table, and the root as nothing
 * @param target block to copy
 * @param find finder of the text to mark, when the query has text
 * @returns the copy, without source positions, and a cell's place
 */
function copyBody(target: IndexedNode, find: TextFinder | undefined): Body {
  const { node, parent } = target;

  if (parent === undefined) {
    return {};
  }

  const isCell = node.type === 'tableCell' && isNativeNode(node);
  const isMember =
    (node.type === 'tableRow' || node.type === 'listItem') &&
    isNativeNode(node);
  const copy: MdcxNode<string> = isCell
    ? ({ type: 'paragraph', children: getChildren(node) } as MdcxNode<string>)
    : isMember
      ? ({ ...parent.node, children: [node] } as MdcxNode<string>)
      : node;

  // an empty cell has no paragraph to write
  const isEmpty = isCell && getChildren(node).length === 0;

  return {
    ...(!isEmpty && {
      node: stripRanges(find === undefined ? copy : markText(copy, find)),
    }),
    ...(isCell && { cell: [parent.position, target.position] }),
  };
}

/**
 * builds a hit block
 * @param place where the hit points
 * @param place.uri name of the document
 * @param place.at node occurrence the hit describes
 * @param place.field attribute the hit names
 * @param body copied content and a cell's place
 * @returns an `mdcx:hit` block
 */
function createHit(
  place: {
    uri: string | undefined;
    at: IndexedNode;
    field?: string;
  },
  body: Body,
): MdcxNode<string> {
  const { uri, at, field } = place;
  const line = at.node.range?.start.line;
  const attributes: Record<string, JsonValue> = {
    ...(uri !== undefined && { document: uri }),
    ...(line !== undefined && { line }),
    path: at.path.filter((step) => typeof step === 'number'),
    source: findSource(at) ?? toPosition(at.path),
    ...(field !== undefined && { field }),
    ...(body.cell !== undefined && { cell: [...body.cell] }),
  };

  return {
    type: 'hit',
    kind: 'mdcx',
    form: 'block',
    attributes,
    children: body.node === undefined ? [] : [body.node],
  } as MdcxNode<string>;
}

/**
 * copies a node without the source ranges of it and its descendants
 * @param node node to copy
 * @returns the copy
 */
function stripRanges(node: MdcxNode<string>): MdcxNode<string> {
  const { range: _range, ...fields } = node;

  return (
    'children' in fields
      ? { ...fields, children: getChildren(node).map(stripRanges) }
      : fields
  ) as MdcxNode<string>;
}
