import { toRoot } from '#mdcx';

import { matchesAttributes } from '#selector/attributes';
import { checkQuery } from '#selector/query';
import { listSectionMembers } from '#selector/sections';
import { getChildren, getTextContent, isNativeNode } from '#tree';
import { listSelectors, matchesSelector } from '#validator/schema';

import type { Mdcx } from '#mdcx';

import type {
  IndexedNode,
  NodeMatch,
  NodeQuery,
  QueryAxis,
  RefSpan,
} from '#selector/types';

import type { NodePath } from '#tree';

import type { DeepReadonly, MdcxNode, MdcxRoot } from '#types';

/** test of one indexed node against one query criterion */
type NodeTest = (entry: IndexedNode) => boolean;

/**
 * selects nodes by type, reference, span, attributes, section, row and scope
 * @param document document to query, wrapped or plain; never modified
 * @param query node-level criteria, all of which must hold
 * @returns read-only matches with paths and source ranges, unique and in document order
 * @throws {TypeError} when the query is malformed
 * @throws {RangeError} when a span end is ambiguous, ends are not siblings, or the end precedes the start
 */
export function select<A extends string>(
  document: Mdcx<A> | MdcxRoot<A>,
  query: NodeQuery,
): Array<NodeMatch<A>> {
  checkQuery(query);

  return findMatches(indexNodes(toRoot(document)), query).map(
    ({ node, path }) => ({
      node: node as DeepReadonly<MdcxNode<A>>,
      path,
      ...(node.range !== undefined && { range: node.range }),
    }),
  );
}

/**
 * evaluates a query over indexed nodes
 * @param entries every node occurrence in document order
 * @param query criteria to apply
 * @returns matching nodes, or their neighbours on the query axes, in document order
 */
function findMatches(
  entries: readonly IndexedNode[],
  query: NodeQuery,
): IndexedNode[] {
  const tests = listTests(entries, query);
  const matches = entries.filter((entry) => tests.every((test) => test(entry)));

  return query.axis === undefined
    ? matches
    : relate(
        matches,
        typeof query.axis === 'string' ? [query.axis] : query.axis,
      );
}

/**
 * builds one test per given criterion
 * @param entries every node occurrence in document order
 * @param query criteria to compile
 * @returns tests that must all pass
 */
function listTests(
  entries: readonly IndexedNode[],
  query: NodeQuery,
): NodeTest[] {
  const isTyped = createTypeTest(query.node);

  return [
    ...listNodeTests(query, isTyped),
    ...listPlacementTests(entries, query, isTyped),
  ];
}

/**
 * builds the tests that read only the node itself
 * @param query criteria to compile
 * @param isTyped test for the `node` selectors
 * @returns tests for the given type, reference, attribute and row criteria
 */
function listNodeTests(query: NodeQuery, isTyped: NodeTest): NodeTest[] {
  const { node, ref, where, row } = query;
  const refs = new Set(typeof ref === 'string' ? [ref] : ref);
  const firstCellTexts = new Set(typeof row === 'string' ? [row] : row);

  return [
    node !== undefined && isTyped,
    ref !== undefined &&
      (({ node: { ref: own } }: IndexedNode) =>
        own !== undefined && refs.has(own)),
    where !== undefined &&
      (({ node: { attributes } }: IndexedNode) =>
        matchesAttributes(attributes, where)),
    row !== undefined &&
      (({ node: target }: IndexedNode) => isRowOf(target, firstCellTexts)),
  ].filter((test): test is NodeTest => test !== false);
}

/**
 * builds the tests that place the node among others
 * @param entries every node occurrence in document order
 * @param query criteria to compile
 * @param isTyped test for the `node` selectors, which also limits span ends
 * @returns tests for the given span, section and scope criteria
 */
function listPlacementTests(
  entries: readonly IndexedNode[],
  query: NodeQuery,
  isTyped: NodeTest,
): NodeTest[] {
  const { span, section, within } = query;
  const memberSets = [
    span && listSpan(entries.filter(isTyped), span),
    section === undefined ? undefined : listSectionMembers(entries, section),
  ].filter((members) => members !== undefined);
  const scopeNodes = within && new Set(findMatches(entries, within));

  return [
    ...memberSets.map(
      (members): NodeTest =>
        (entry) =>
          members.has(entry),
    ),
    ...(scopeNodes === undefined
      ? []
      : [(entry: IndexedNode) => isWithin(entry, scopeNodes)]),
  ];
}

/**
 * creates the test for `kind:type` selectors
 * @param node selectors, any of which must match; omit to accept every node
 * @returns test accepting matching nodes
 */
function createTypeTest(node: NodeQuery['node']): NodeTest {
  const selectors = listSelectors(node);

  return ({ node: { kind, type } }) =>
    node === undefined ||
    selectors.some((selector) =>
      matchesSelector(selector, kind ?? 'common', type),
    );
}

/**
 * checks whether a node is a native table row starting with one of the texts
 * @param node node to check
 * @param firstCellTexts accepted first-cell texts
 * @returns whether the node is such a row
 */
function isRowOf(
  node: MdcxNode<string>,
  firstCellTexts: ReadonlySet<string>,
): boolean {
  return (
    node.type === 'tableRow' &&
    isNativeNode(node) &&
    getChildren(node)
      .slice(0, 1)
      .some((cell) => firstCellTexts.has(getTextContent(cell)))
  );
}

/**
 * resolves an inclusive sibling run
 * @param candidates nodes the span ends may name, in document order
 * @param span references of the first and last node
 * @returns the nodes in the run, or none when an end is missing
 * @throws {RangeError} when an end is ambiguous, the ends are not siblings, or the end precedes the start
 */
function listSpan(
  candidates: readonly IndexedNode[],
  span: RefSpan,
): Set<IndexedNode> {
  const from = findReferenced(candidates, span.from);
  const to = findReferenced(candidates, span.to);

  if (from === undefined || to === undefined) {
    return new Set();
  }

  if (from.parent !== to.parent) {
    throw new RangeError(
      `Span ends "${span.from}" and "${span.to}" are not siblings.`,
    );
  }

  if (to.position < from.position) {
    throw new RangeError(
      `Span end "${span.to}" precedes its start "${span.from}" in the document.`,
    );
  }

  return new Set(
    (from.parent?.children ?? [from]).slice(from.position, to.position + 1),
  );
}

/**
 * finds the single node carrying a reference
 * @param candidates nodes to search, in document order
 * @param ref reference to find
 * @returns the node, or undefined when none carries the reference
 * @throws {RangeError} when several nodes carry the reference
 */
function findReferenced(
  candidates: readonly IndexedNode[],
  ref: string,
): IndexedNode | undefined {
  const carriers = candidates.filter(({ node }) => node.ref === ref);

  if (carriers.length > 1) {
    const namespaces = carriers.map(({ node }) => node.kind ?? 'common');

    throw new RangeError(
      `Reference "${ref}" exists in several namespaces (${namespaces.join(', ')}); a span needs a unique reference.`,
    );
  }

  return carriers[0];
}

/**
 * checks whether a node is a scope node or descends from one
 * @param entry node to check
 * @param scopeNodes nodes delimiting the scope
 * @returns whether the node lies in the scope
 */
function isWithin(
  entry: IndexedNode,
  scopeNodes: ReadonlySet<IndexedNode>,
): boolean {
  return (
    scopeNodes.has(entry) ||
    (entry.parent !== undefined && isWithin(entry.parent, scopeNodes))
  );
}

/**
 * replaces matches with their neighbours on the given axes
 * @param matches matching nodes in document order
 * @param axes relations to follow
 * @returns the related nodes, unique and in document order
 */
function relate(
  matches: readonly IndexedNode[],
  axes: readonly QueryAxis[],
): IndexedNode[] {
  const related = new Set(
    matches.flatMap((entry) =>
      axes.flatMap((axis) => listRelated(entry, axis)),
    ),
  );

  return [...related].sort((left, right) => left.order - right.order);
}

/**
 * lists the neighbours of one node on one axis
 * @param entry node whose neighbours to list
 * @param axis relation to follow
 * @returns the related nodes; siblings exclude this node only
 */
function listRelated(entry: IndexedNode, axis: QueryAxis): IndexedNode[] {
  switch (axis) {
    case 'parent':
      return entry.parent ? [entry.parent] : [];
    case 'children':
      return entry.children;
    default:
      return (entry.parent?.children ?? []).filter(
        (sibling) => sibling !== entry,
      );
  }
}

/**
 * indexes every node occurrence of a document in document order, so a node
 * object reused at several places yields one entry per place
 * @param root document tree
 * @returns occurrences linked to their parents and children
 */
function indexNodes(root: MdcxNode<string>): IndexedNode[] {
  const entries: IndexedNode[] = [];

  /**
   * indexes one occurrence and its descendants
   * @param node node at this place
   * @param path structural path of this place
   * @param parent occurrence of the parent, absent for the root
   */
  const visit = (
    node: MdcxNode<string>,
    path: NodePath,
    parent?: IndexedNode,
  ): void => {
    const entry: IndexedNode = {
      node,
      path,
      parent,
      children: [],
      order: entries.length,
      position: parent?.children.length ?? 0,
    };

    entries.push(entry);
    parent?.children.push(entry);

    for (const [index, child] of getChildren(node).entries()) {
      visit(child, [...path, 'children', index], entry);
    }
  };

  visit(root, []);

  return entries;
}
