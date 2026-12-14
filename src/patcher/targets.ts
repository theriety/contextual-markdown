import { hash } from '#hash';
import { readExtents } from '#parser/extents';
import { select } from '#select';

import { getChildren } from '#tree';

import { PatchError } from './errors';
import { findLineEnd, findLineStart } from './lines';

import type { MetadataRange } from '#lexer/types';

import type { NodeMatch } from '#selector/types';

import type { NodePath } from '#tree';

import type { MdcxNode, SourceRange } from '#types';

import type { PatchSource, PatchTarget, TargetNode, TargetRun } from './types';

/** a child's path ends with its parent's `children` key and its index */
const CHILD_STEP = 2;

/**
 * finds the path of a node's parent
 * @param path structural path of a child node
 * @returns the path without the final `children` key and child index
 */
export function getParentPath(path: NodePath): NodePath {
  return path.slice(0, -CHILD_STEP);
}

/**
 * reads a child's position from its path
 * @param path structural path of a child
 * @returns its index among its siblings
 */
export function positionOf(path: NodePath): number {
  return Number(path.at(-1));
}

/**
 * reads the last node of a run
 * @param run sibling run in document order
 * @returns its last node
 */
export function lastTarget(run: TargetRun): TargetNode {
  return run.slice(1).reduce((_, node) => node, run[0]);
}

/**
 * resolves a target to the nodes it names in the parsed source
 * @param source parsed source of the batch
 * @param target `select` match or query
 * @returns the target nodes, one contiguous run of siblings in document order
 * @throws {PatchError} `no-match` when the target names nothing, `stale` when a match no longer names its node, `ambiguous` when the nodes are not one sibling run
 */
export function resolveTarget(
  source: PatchSource,
  target: PatchTarget,
): TargetRun {
  const [first, ...rest] =
    'path' in target
      ? [checkMatch(source, target)]
      : select(source.root, target).map(({ path }) => locateNode(source, path));

  if (first === undefined) {
    throw new PatchError('no-match', 'The patch target matches no node.');
  }

  assertSiblingRun(first, rest);
  [first, ...rest].forEach(assertWritten);

  return [first, ...rest];
}

/**
 * checks whether a cell is one GFM added to pad a short row, which has no
 * source: it sits, empty, at the end of its row
 * @param node a child of the parent
 * @param parent the node's parent
 * @returns whether the node is a padding cell
 */
export function isPaddingCell(
  node: MdcxNode<string>,
  parent: MdcxNode<string>,
): boolean {
  const { start, end } = offsetsOf(node.range);

  return (
    node.type === 'tableCell' &&
    start === end &&
    end === offsetsOf(parent.range).end
  );
}

/**
 * refuses a cell GFM added to pad a short row: it has no source to edit
 * @param target edit target
 * @throws {PatchError} `unsupported` when the target is a padding cell
 */
function assertWritten(target: TargetNode): void {
  const { node, parent } = target;

  if (parent !== undefined && isPaddingCell(node, parent)) {
    throw new PatchError(
      'unsupported',
      'A cell that pads a short row has no source to edit.',
    );
  }
}

/**
 * resolves a target that must name exactly one node
 * @param source parsed source of the batch
 * @param target `select` match or query
 * @returns the single target node
 * @throws {PatchError} `ambiguous` when the target names several nodes, or any failure of `resolveTarget`
 */
export function resolveSingleTarget(
  source: PatchSource,
  target: PatchTarget,
): TargetNode {
  const [node, ...rest] = resolveTarget(source, target);

  if (rest.length > 0) {
    throw new PatchError(
      'ambiguous',
      'The patch target must match exactly one node.',
    );
  }

  return node;
}

/**
 * finds a node by structural path with its parent and source extent
 * @param source parsed source of the batch
 * @param path structural path from the root
 * @returns the node at the path
 * @throws {PatchError} `stale` when the path names no node
 */
export function locateNode(source: PatchSource, path: NodePath): TargetNode {
  let node: MdcxNode<string> | undefined = source.root;
  let parent: MdcxNode<string> | undefined;

  for (let index = 1; index < path.length && node !== undefined; index += 2) {
    parent = node;
    node = getChildren(node)[Number(path[index])];
  }

  if (node === undefined) {
    throw new PatchError(
      'stale',
      `No node exists at path ${JSON.stringify(path)}; select it again from this source.`,
    );
  }

  return { node, path, parent, ...measureExtent(source, node) };
}

/**
 * measures the blank source between an empty cell's pipes, which content
 * written into the cell replaces so it takes one space on each side
 * @param source parsed source of the batch
 * @param cell empty cell written in its row
 * @returns start and end offsets of the blank between the pipes
 */
export function measureEmptyCell(
  source: PatchSource,
  cell: TargetNode,
): { start: number; end: number } {
  const { text } = source;

  return {
    start: text.lastIndexOf('|', cell.start - 1) + 1,
    end: cell.end + text.slice(cell.end).search(/[^ \t]|$/),
  };
}

/**
 * reads the metadata syntax extents recorded for a node
 * @param source parsed source of the batch
 * @param node parsed node
 * @returns the extents of its mapping, reference or front matter, when written
 */
export function getExtents(
  source: PatchSource,
  node: MdcxNode<string>,
): MetadataRange {
  return readExtents(source.extents, node) ?? {};
}

/**
 * reads the offsets of a source extent
 * @param range source extent
 * @returns its start and end offsets
 * @throws {PatchError} `unsupported` when the extent has no offsets
 */
export function offsetsOf(range: SourceRange | undefined): {
  start: number;
  end: number;
} {
  const start = range?.start.offset;
  const end = range?.end.offset;

  if (start === undefined || end === undefined) {
    throw new PatchError(
      'unsupported',
      'The patch target has no source offsets.',
    );
  }

  return { start, end };
}

/**
 * checks a `select` match against the node now at its path
 * @param source parsed source of the batch
 * @param match matched path with the matched node, source extent, or both
 * @returns the node at the path
 * @throws {PatchError} `stale` when the node at the path differs from the matched one
 */
function checkMatch(source: PatchSource, match: NodeMatch): TargetNode {
  const current = locateNode(source, match.path);
  const { range } = current.node;
  const isMoved =
    match.range !== undefined &&
    (range?.start.offset !== match.range.start.offset ||
      range?.end.offset !== match.range.end.offset);

  // an untyped match may carry only its extent; `checkEdit` requires one of the two
  const matched: unknown = match.node;
  const isChanged =
    matched !== undefined && hash(match.node) !== hash(current.node);

  if (isMoved || isChanged) {
    throw new PatchError(
      'stale',
      `The match at path ${JSON.stringify(match.path)} is stale; select it again from this source.`,
    );
  }

  return current;
}

/**
 * computes the source offsets a node occupies; a row owns its whole line,
 * including an optional trailing `;;` closer
 * @param source parsed source of the batch
 * @param node parsed node
 * @returns start and end offsets
 */
function measureExtent(
  source: PatchSource,
  node: MdcxNode<string>,
): { start: number; end: number } {
  const { text } = source;
  const { start, end } = offsetsOf(node.range);
  const lineStart = findLineStart(text, start);
  const lineEnd = findLineEnd(text, end);

  // a row starts after the blockquote markers and indentation of its line
  if (node.type === 'tableRow') {
    const container = text.slice(lineStart, start).search(/[^ \t>]|$/);

    return { start: lineStart + container, end: lineEnd };
  }

  // an empty cell sits after the space that follows its opening pipe, so
  // content written there takes one space on each side
  if (node.type === 'tableCell' && start === end) {
    const pipe = text.lastIndexOf('|', start - 1);
    const offset = Math.min(
      start,
      pipe + (text.charAt(pipe + 1) === ' ' ? 2 : 1),
    );

    return { start: offset, end: offset };
  }

  return { start, end };
}

/**
 * checks that nodes form one contiguous run of siblings
 * @param first first resolved node in document order
 * @param rest the other resolved nodes in document order
 * @throws {PatchError} `ambiguous` when the nodes have different parents or a gap
 */
function assertSiblingRun(
  first: TargetNode,
  rest: readonly TargetNode[],
): void {
  for (const [index, entry] of rest.entries()) {
    if (
      entry.parent !== first.parent ||
      positionOf(entry.path) !== positionOf(first.path) + index + 1
    ) {
      throw new PatchError(
        'ambiguous',
        'The patch target must match one contiguous run of sibling nodes.',
      );
    }
  }
}
