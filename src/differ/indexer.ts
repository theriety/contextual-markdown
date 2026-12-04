import { getIdentity, getTextContent, normalizeNode, walk } from '#tree';

import type { MdcxNode, MdcxRoot } from '#types/ast';

import type { NodeIdentity, Path, SemanticFields } from '#types/diff';

/** one occurrence in an immutable input snapshot */
export interface IndexedNode {
  node: MdcxNode<string>;
  path: Path;
  children: IndexedNode[];
  fingerprint: string;
  text: string;
  fields: SemanticFields;
  parent?: IndexedNode;
  identity?: NodeIdentity;
}

/** property and child index form one path step */
const PATH_STEP = 2;

/**
 * indexes only structural descendants with normalized semantic fingerprints
 * @param root validated input snapshot
 * @returns preorder occurrence index
 */
export function indexTree(root: MdcxRoot<string>): IndexedNode[] {
  const entries: IndexedNode[] = [];
  const byPath = new Map<string, IndexedNode>();
  walk(root, ({ node, path }) => {
    const projected = normalizeNode(node);
    const fields = Object.fromEntries(
      Object.entries(projected).filter(([key]) => key !== 'children'),
    );
    const parent = byPath.get(
      JSON.stringify(path.slice(0, path.length - PATH_STEP)),
    );
    const entry: IndexedNode = {
      node,
      path,
      parent,
      children: [],
      identity: getIdentity(node),
      fingerprint: JSON.stringify(projected),
      text: getTextContent(node),
      fields,
    };

    if (path.length > 0) {
      parent?.children.push(entry);
    }

    entries.push(entry);
    byPath.set(JSON.stringify(path), entry);
  });

  return entries;
}
