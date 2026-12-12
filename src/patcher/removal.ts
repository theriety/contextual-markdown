import { getChildren } from '#tree';

import { PatchError } from './errors';
import { getLayout } from './layout';
import {
  findLineEnd,
  findLineStart,
  isBlankLine,
  skipBlankLines,
  skipBlankLinesBack,
  skipLineBreak,
  skipSpacesBack,
} from './lines';
import { assertNotHeader, assertNotRoot } from './nodes';
import { getParentPath, lastTarget, locateNode, positionOf } from './targets';

import type { MdcxNode } from '#types';

import type { PatchSource, Splice, TargetNode, TargetRun } from './types';

/**
 * widens a removal of every item of a list to the list itself, which would
 * otherwise remain without items, unless the batch places content in it
 * @param source parsed source of the batch
 * @param targets the run, in document order
 * @param placed keys of the parents the batch places content in
 * @returns the run to remove
 */
export function widenRemoval(
  source: PatchSource,
  targets: TargetRun,
  placed: ReadonlySet<string>,
): TargetRun {
  const [first] = targets;
  const parent = locateNode(source, getParentPath(first.path));

  return parent.node.type === 'list' &&
    targets.length === getChildren(parent.node).length &&
    !placed.has(JSON.stringify(parent.path))
    ? [parent]
    : targets;
}

/**
 * removes a sibling run with the source it owns: a block owns its lines and
 * the blank lines towards its next sibling, or towards its previous one when
 * it is last; a cell owns one separating pipe; an inline node owns its extent
 * and the spaces it leaves at the edge of its block or line, or else one of
 * two spaces around it
 * @param source parsed source of the batch
 * @param targets the run, in document order
 * @returns the splice removing the run
 * @throws {PatchError} `unsupported` when the run is the document, a table's header row or cell, every cell of a row or every node of inline content
 */
export function removeNodes(source: PatchSource, targets: TargetRun): Splice {
  const [first] = targets;
  assertNotRoot(first);
  assertNotHeader(first);
  const parent = locateNode(source, getParentPath(first.path)).node;
  const siblings = getChildren(parent);

  switch (getLayout(first.node)) {
    case 'phrasing':
      if (targets.length === siblings.length) {
        throw new PatchError(
          'unsupported',
          'Inline content cannot lose every node; remove its parent instead.',
        );
      }

      return removeInline(source, targets, siblings);
    case 'cell':
      return removeCells(source, targets, siblings.length);
    default:
      // an emptied blockquote keeps a bare `>` line, so it stays a blockquote
      if (parent.type === 'blockquote' && targets.length === siblings.length) {
        return {
          start: skipSpacesBack(source.text, first.start),
          end: lastTarget(targets).end,
          text: '',
        };
      }

      return removeLines(source, targets, siblings.length);
  }
}

/**
 * removes inline source with what it leaves at an edge, since a block or
 * line starting or ending with spaces would keep them in the source: its
 * whole line when nothing else is on it, so the block neither splits nor
 * gains a blank line; the spaces after it at the start of content; the
 * spaces before it at the end of content or before a hard break; or else one
 * of two spaces that would meet
 * @param source parsed source of the batch
 * @param targets inline siblings, in document order
 * @param siblings every inline sibling
 * @returns the splice removing the run
 */
function removeInline(
  source: PatchSource,
  targets: TargetRun,
  siblings: ReadonlyArray<MdcxNode<string>>,
): Splice {
  const { text } = source;
  const [first] = targets;
  const { start } = first;
  const { end } = lastTarget(targets);
  const index = positionOf(first.path);
  const next = siblings.at(index + targets.length);
  const lineStart = findLineStart(text, start);
  const lineEnd = findLineEnd(text, end);
  const spaces = text.slice(end, lineEnd).search(/[^ \t]|$/);
  const isLineStart = isBlankLine(text.slice(lineStart, start));
  const isBreak = next?.type === 'break';
  const isLineEnd = end + spaces === lineEnd && !isBreak;

  // alone after container prefixes: the line goes with its line break
  if (isLineStart && isLineEnd) {
    return { start: lineStart, end: skipLineBreak(text, lineEnd), text: '' };
  }

  // alone after a list marker: the next line's content moves up
  if (index === 0 && isLineEnd) {
    const following = skipLineBreak(text, lineEnd);

    return {
      start,
      end: following + text.slice(following).search(/[^ \t>]|$/),
      text: '',
    };
  }

  // the content of the block or line starts here: take the spaces after
  if (index === 0 || isLineStart) {
    return { start, end: end + spaces, text: '' };
  }

  // the content ends here: take the spaces before
  if (next === undefined || isBreak || isLineEnd) {
    return { start: skipSpacesBack(text, start), end, text: '' };
  }

  const isSpaced = text.charAt(start - 1) === ' ' && text.charAt(end) === ' ';

  return { start, end: isSpaced ? end + 1 : end, text: '' };
}

/**
 * removes cells with the pipe that separates them from a neighbour
 * @param source parsed source of the batch
 * @param targets cells of one row, in document order
 * @param count number of cells in the row
 * @returns the splice removing the cells
 * @throws {PatchError} `unsupported` when the run is every cell of the row
 */
function removeCells(
  source: PatchSource,
  targets: TargetRun,
  count: number,
): Splice {
  const [first] = targets;
  const last = lastTarget(targets);
  const index = positionOf(first.path);
  const sibling = (offset: number): TargetNode =>
    locateNode(source, [...first.path.slice(0, -1), index + offset]);

  if (targets.length === count) {
    throw new PatchError(
      'unsupported',
      'A table row cannot lose every cell; remove the row instead.',
    );
  }

  return index + targets.length < count
    ? { start: first.start, end: sibling(targets.length).start, text: '' }
    : { start: sibling(-1).end, end: last.end, text: '' };
}

/**
 * removes blocks, list items or rows with the lines they own
 * @param source parsed source of the batch
 * @param targets the run, in document order
 * @param count number of siblings in the parent
 * @returns the splice removing the run
 */
function removeLines(
  source: PatchSource,
  targets: TargetRun,
  count: number,
): Splice {
  const { text } = source;
  const [first] = targets;
  const last = lastTarget(targets);
  const lineStart = findLineStart(text, first.start);
  const lineEnd = findLineEnd(text, last.end);

  const index = positionOf(first.path);

  // a block sharing its line with other content owns exactly its extent, but
  // a first block after a list marker pulls the next block up onto the
  // marker's line, so the blank lines between cannot end the item
  if (
    !isBlankLine(text.slice(lineStart, first.start)) ||
    text.slice(last.end, lineEnd).trim() !== ''
  ) {
    const isPulled =
      index === 0 &&
      index + targets.length < count &&
      text.slice(last.end, lineEnd).trim() === '';

    return {
      start: first.start,
      end: isPulled
        ? locateNode(source, [
            ...getParentPath(first.path),
            'children',
            targets.length,
          ]).start
        : last.end,
      text: '',
    };
  }

  const end = skipLineBreak(text, lineEnd);

  if (index + targets.length < count) {
    return { start: lineStart, end: skipBlankLines(text, end), text: '' };
  }

  return {
    start: index > 0 ? skipBlankLinesBack(text, lineStart) : lineStart,
    end,
    text: '',
  };
}
