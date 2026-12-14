import type { MetadataRange, SourceContext } from '#lexer/types';

import type { SourceRange } from '#types';

/** a node identified by its type and original source extent */
interface PositionedNode {
  /** node discriminant */
  readonly type: string;
  /** original source extent, absent for a node not yet positioned */
  readonly range?: SourceRange;
}

/**
 * keys a positioned node in the metadata extent table; a node's type and
 * offsets identify it, as no two nodes of one type share both offsets
 * @param node node with its type and source extent
 * @returns the table key, or nothing for a node without offsets
 */
function extentKey(node: PositionedNode): string | undefined {
  const start = node.range?.start.offset;
  const end = node.range?.end.offset;

  return start === undefined || end === undefined
    ? undefined
    : `${node.type}@${start}-${end}`;
}

/**
 * records the metadata syntax extents of a positioned node
 * @param context shared parsing context holding the extent table
 * @param node node with its type and source extent
 * @param extents extents of the node's mapping, reference or front matter
 */
export function recordExtents(
  context: SourceContext,
  node: PositionedNode,
  extents: MetadataRange | undefined,
): void {
  const key = extentKey(node);

  if (key !== undefined && extents !== undefined) {
    context.extents.set(key, extents);
  }
}

/**
 * reads the metadata syntax extents recorded for a node
 * @param extents extent table of a parse
 * @param node node with its type and source extent
 * @returns the extents of its mapping, reference or front matter, when recorded
 */
export function readExtents(
  extents: ReadonlyMap<string, MetadataRange>,
  node: PositionedNode,
): MetadataRange | undefined {
  const key = extentKey(node);

  return key === undefined ? undefined : extents.get(key);
}
