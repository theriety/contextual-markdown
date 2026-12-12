import { getTextContent } from '#tree';

import type { IndexedNode, SectionSelector } from './types';

/** a heading and the siblings it owns */
interface Section {
  heading: IndexedNode;
  depth: number;
  members: IndexedNode[];
}

/** headings and their nesting */
interface Outline {
  sections: Section[];
  /** innermost heading enclosing each node, across block boundaries */
  enclosing: Map<IndexedNode, IndexedNode | undefined>;
}

/**
 * collects the members of every section named by a heading or heading path
 * @param entries every node in document order
 * @param section one section selector or alternatives
 * @returns each matching heading and the siblings it owns
 */
export function listSectionMembers(
  entries: readonly IndexedNode[],
  section: SectionSelector | readonly SectionSelector[],
): Set<IndexedNode> {
  const { sections, enclosing } = outlineNodes(entries);
  const selectors =
    typeof section === 'object' && 'length' in section ? section : [section];
  const paths = selectors.map((selector) =>
    typeof selector === 'string' ? [selector] : selector.path,
  );

  return new Set(
    sections
      .filter(({ heading }) =>
        paths.some((path) => matchesPath(heading, path, enclosing)),
      )
      .flatMap(({ members }) => members),
  );
}

/**
 * checks a heading against a heading path ending at it
 * @param heading heading to check
 * @param path heading texts from an enclosing section down to this heading
 * @param enclosing innermost enclosing heading of each node
 * @returns whether the heading and its enclosing headings carry the path
 */
function matchesPath(
  heading: IndexedNode,
  path: readonly string[],
  enclosing: ReadonlyMap<IndexedNode, IndexedNode | undefined>,
): boolean {
  if (getTextContent(heading.node) !== path.at(-1)) {
    return false;
  }

  const outer = enclosing.get(heading);

  return (
    path.length === 1 ||
    (outer !== undefined && matchesPath(outer, path.slice(0, -1), enclosing))
  );
}

/**
 * derives sections from heading depths within each list of siblings
 * @param entries every node in document order, parents before children
 * @returns sections and the innermost enclosing heading of each node
 */
function outlineNodes(entries: readonly IndexedNode[]): Outline {
  const sections: Section[] = [];
  const enclosing = new Map<IndexedNode, IndexedNode | undefined>();

  for (const container of entries) {
    const outline = outlineSiblings(
      container.children,
      enclosing.get(container),
    );

    sections.push(...outline.sections);

    for (const [node, heading] of outline.enclosing) {
      enclosing.set(node, heading);
    }
  }

  return { sections, enclosing };
}

/**
 * derives the sections of one list of siblings
 * @param siblings children of one node, in order
 * @param outer heading enclosing their parent, if any
 * @returns sections opened among the siblings and the heading enclosing each sibling
 */
function outlineSiblings(
  siblings: readonly IndexedNode[],
  outer: IndexedNode | undefined,
): Outline {
  const sections: Section[] = [];
  const enclosing = new Map<IndexedNode, IndexedNode | undefined>();
  const open: Section[] = [];

  for (const sibling of siblings) {
    const depth = 'depth' in sibling.node ? sibling.node.depth : undefined;

    while (depth !== undefined && (open.at(-1)?.depth ?? 0) >= depth) {
      open.pop();
    }

    enclosing.set(sibling, open.at(-1)?.heading ?? outer);

    for (const owner of open) {
      owner.members.push(sibling);
    }

    if (depth === undefined) {
      continue;
    }

    const opened = { heading: sibling, depth, members: [sibling] };
    open.push(opened);
    sections.push(opened);
  }

  return { sections, enclosing };
}
