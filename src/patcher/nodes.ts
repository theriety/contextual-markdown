import { getChildren } from '#tree';

import { PatchError } from './errors';
import { getIndent, indentLines, readContainerPrefix } from './indentation';
import { getLayout, render } from './layout';
import { findLineEnd, findLineStart, skipLineBreak } from './lines';
import {
  getParentPath,
  lastTarget,
  locateNode,
  measureEmptyCell,
  offsetsOf,
  positionOf,
} from './targets';

import type { MdcxNode } from '#types';

import type {
  InsertEdit,
  PatchContent,
  PatchSource,
  Splice,
  TargetNode,
  TargetRun,
} from './types';

/** text opening a list item, or the annotation header of one */
const ITEM_START = /^[ \t]*(?:::|[-+*]|\d{1,9}[.)])(?:[ \t]|$)/;

/**
 * replaces a sibling run with new content
 * @param source parsed source of the batch
 * @param targets the run, in document order
 * @param content source text or nodes
 * @returns the splice writing the replacement
 */
export function replaceNodes(
  source: PatchSource,
  targets: TargetRun,
  content: PatchContent,
): Splice {
  const [first] = targets;
  const last = lastTarget(targets);
  assertNotRoot(first);
  const index = positionOf(first.path);
  const text = writeContent(source, first, {
    content,
    neighbours: {
      indexes: [index - 1, index + targets.length],
      ...first,
      end: last.end,
    },
  });

  // content written into an empty cell takes one space on each side
  return first === last &&
    first.node.type === 'tableCell' &&
    first.start === first.end
    ? { ...measureEmptyCell(source, first), text: ` ${text} ` }
    : { start: first.start, end: last.end, text };
}

/**
 * inserts content beside a sibling run or as the first or last child of one block
 * @param source parsed source of the batch
 * @param targets the run, in document order; a single block for first or last
 * @param edit where the content goes and the content
 * @param edit.position where the content goes
 * @param edit.content source text or nodes
 * @returns the splice writing the insertion
 * @throws {PatchError} `ambiguous` when a child insertion names several nodes, `unsupported` when the place cannot take the content, `invalid-result` when text inserted into a list does not open an item
 */
export function insertNodes(
  source: PatchSource,
  targets: TargetRun,
  edit: Pick<InsertEdit, 'position' | 'content'>,
): Splice {
  const { position, content } = edit;
  const [first] = targets;
  const isBeside = position === 'before' || position === 'after';

  // text is parsed on its own, so only text opening an item becomes one
  if (
    first.node.type === (isBeside ? 'listItem' : 'list') &&
    typeof content === 'string' &&
    !ITEM_START.test(content)
  ) {
    throw new PatchError(
      'invalid-result',
      'A list holds only list items; write inserted text as an item, such as `- x`.',
    );
  }

  if (isBeside) {
    return insertBeside(source, targets, { position, content });
  }

  if (targets.length > 1) {
    throw new PatchError(
      'ambiguous',
      'A first or last child insertion needs exactly one target node.',
    );
  }

  const children = getChildren(first.node);

  if (children.length === 0) {
    return insertFirstChild(source, first, content);
  }

  const index = position === 'first' ? 0 : children.length - 1;
  const child = locateNode(source, [...first.path, 'children', index]);

  return insertNodes(source, [child], {
    position: position === 'first' ? 'before' : 'after',
    content,
  });
}

/**
 * inserts content before the first or after the last node of a sibling run
 * @param source parsed source of the batch
 * @param targets the run, in document order
 * @param edit where the content goes and the content
 * @param edit.position before or after the run
 * @param edit.content source text or nodes
 * @returns the splice writing the insertion
 */
function insertBeside(
  source: PatchSource,
  targets: TargetRun,
  edit: {
    position: 'before' | 'after';
    content: InsertEdit['content'];
  },
): Splice {
  const { position, content } = edit;
  const [first] = targets;

  const anchor = position === 'before' ? first : lastTarget(targets);
  assertNotRoot(anchor);
  assertNotHeader(anchor);
  const gap = writeGap(source, anchor);
  const offset = position === 'before' ? anchor.start : anchor.end;
  const index = positionOf(anchor.path);
  const written = writeContent(source, anchor, {
    content,
    neighbours: {
      indexes: position === 'before' ? [index - 1, index] : [index, index + 1],
      start: offset,
      end: offset,
    },
  });

  const opening =
    position === 'before' ? openBlankLine(source, anchor) : undefined;

  return opening === undefined
    ? {
        start: offset,
        end: offset,
        text: position === 'before' ? `${written}${gap}` : `${gap}${written}`,
      }
    : {
        start: opening.start,
        end: offset,
        text: `${opening.text}${written}${gap}`,
      };
}

/** the siblings beside the place of written content */
interface Neighbours {
  /** positions of the siblings before and after the place */
  readonly indexes: readonly [number, number];
  /** source offset where the place starts */
  readonly start: number;
  /** source offset where the place ends */
  readonly end: number;
}

/**
 * writes content laid out and indented for a target's place
 * @param source parsed source of the batch
 * @param target node whose place the content takes or joins
 * @param edit the content and the siblings beside its place
 * @param edit.content source text or nodes
 * @param edit.neighbours the siblings beside the place
 * @returns the content source
 */
export function writeContent(
  source: PatchSource,
  target: TargetNode,
  edit: { content: PatchContent; neighbours: Neighbours },
): string {
  const { newline } = source;
  const layout = getLayout(target.node);
  const marker = layout === 'item' ? findMarker(source, target) : '';

  return indentLines(
    render(edit.content, {
      layout,
      newline,
      marker,
      definitions: source.definitions,
      taken: findTaken(source, target, edit.neighbours),
    }),
    getIndent(source, target),
    newline,
  );
}

/**
 * reads the delimiters of the lists beside a place, and of the emphases
 * that touch it, which content written there must not repeat; a sibling the
 * batch removes joins nothing
 * @param source parsed source of the batch
 * @param target node whose place the content takes or joins
 * @param neighbours the siblings beside the place
 * @returns the delimiters
 */
function findTaken(
  source: PatchSource,
  target: TargetNode,
  neighbours: Neighbours,
): ReadonlySet<string> {
  const parentPath = getParentPath(target.path);
  const count = getChildren(locateNode(source, parentPath).node).length;

  return new Set(
    neighbours.indexes
      .filter((index) => index >= 0 && index < count)
      .map((index) => locateNode(source, [...parentPath, 'children', index]))
      .filter(({ path }) => source.removed?.has(JSON.stringify(path)) !== true)
      .map((sibling) => {
        const { node, start, end } = sibling;
        const isTouching = end === neighbours.start || start === neighbours.end;

        if (node.type === 'list') {
          return readMarker(source, getChildren(node)[0]!).replace(/^\d+/, '');
        }

        return ['emphasis', 'strong'].includes(node.type) && isTouching
          ? source.text.charAt(start)
          : '';
      }),
  );
}

/**
 * refuses an edit that would replace, remove or give siblings to the document
 * @param target edit target
 * @throws {PatchError} `unsupported` when the target is the document root
 */
export function assertNotRoot(target: TargetNode): void {
  if (target.path.length === 0) {
    throw new PatchError(
      'unsupported',
      'The document root cannot be replaced, removed or given siblings.',
    );
  }
}

/** a cell's path ends with its row's index, `children` and its own index */
const ROW_OF_CELL = -3;

/**
 * refuses an edit that would move a table's header row from its delimiter
 * row, or change the header's cell count, which sets the table's columns
 * @param target edit target
 * @throws {PatchError} `unsupported` when the target is a table's header row or one of its cells
 */
export function assertNotHeader(target: TargetNode): void {
  const { node, path } = target;
  const isHeaderRow = node.type === 'tableRow' && path.at(-1) === 0;
  const isHeaderCell = node.type === 'tableCell' && path.at(ROW_OF_CELL) === 0;

  if (isHeaderRow || isHeaderCell) {
    throw new PatchError(
      'unsupported',
      `A table header ${isHeaderRow ? 'row' : 'cell'} cannot be removed or given siblings in place.`,
    );
  }
}

/**
 * writes the first child of a named block that has no children yet, on the
 * line after its header and indented as its body
 * @param source parsed source of the batch
 * @param target empty block
 * @param content source text or nodes
 * @returns the splice writing the child
 * @throws {PatchError} `unsupported` when the target is not an empty named block
 */
function insertFirstChild(
  source: PatchSource,
  target: TargetNode,
  content: PatchContent,
): Splice {
  const { node, start } = target;

  if (node.form !== 'block' || !('children' in node)) {
    throw new PatchError(
      'unsupported',
      `A ${node.type} without children has no place to insert one.`,
    );
  }

  const { text, newline } = source;
  const indent = `${readContainerPrefix(text.slice(findLineStart(text, start), start))}  `;
  const offset = findLineEnd(text, start);
  const body = indentLines(
    render(content, {
      layout: 'flow',
      newline,
      marker: '',
      definitions: source.definitions,
      taken: new Set(),
    }),
    indent,
    newline,
  );

  return { start: offset, end: offset, text: `${newline}${indent}${body}` };
}

/**
 * writes the separator between a target and a new sibling
 * @param source parsed source of the batch
 * @param target node beside which the sibling goes
 * @returns the separator, including the indentation of the following line
 */
function writeGap(source: PatchSource, target: TargetNode): string {
  const { newline } = source;
  const indent = getIndent(source, target);

  const loose = `${newline}${indent.trimEnd()}${newline}${indent}`;

  switch (getLayout(target.node)) {
    case 'flow':
      return loose;
    case 'item':
      return isSpacedApart(source, target) ? loose : `${newline}${indent}`;
    case 'row':
      return `${newline}${indent}`;
    case 'cell':
      return ' | ';
    default:
      return '';
  }
}

/** a line break, a line holding at most container prefixes, and another line break */
const BLANK_BETWEEN = /(?:\r\n|\r(?!\n)|\n)[ \t>]*(?:\r\n|\r(?!\n)|\n)/;

/**
 * opens a blank line before content written at the start of a flow block
 * that directly follows its previous sibling, such as a list interrupting a
 * paragraph: written there without one, the content would continue that
 * paragraph
 * @param source parsed source of the batch
 * @param target block the content goes before
 * @returns where the rewritten line start begins and the prefix, blank line and prefix to write there, or nothing when a blank line already separates them
 */
function openBlankLine(
  source: PatchSource,
  target: TargetNode,
): { start: number; text: string } | undefined {
  const { newline, text } = source;
  const index = positionOf(target.path);

  if (getLayout(target.node) !== 'flow') {
    return undefined;
  }

  // a sibling the batch removes no longer precedes the content
  const previous = Array.from({ length: index }, (_, offset) =>
    locateNode(source, [...getParentPath(target.path), 'children', offset]),
  ).findLast(({ path }) => source.removed?.has(JSON.stringify(path)) !== true);

  if (
    previous === undefined ||
    BLANK_BETWEEN.test(text.slice(previous.end, target.start))
  ) {
    return undefined;
  }

  // rewrite the line's prefix so the blank line carries no trailing space
  const indent = getIndent(source, target);
  const start = findLineStart(text, target.start);

  return {
    start,
    text: `${indent.trimEnd()}${newline}${indent}`,
  };
}

/**
 * checks whether a list item is separated from a neighbouring item by a blank line
 * @param source parsed source of the batch
 * @param target list item
 * @returns whether a blank line lies between it and its next item, or its previous one when last
 */
function isSpacedApart(source: PatchSource, target: TargetNode): boolean {
  const parentPath = getParentPath(target.path);
  const count = getChildren(locateNode(source, parentPath).node).length;
  const index = positionOf(target.path);
  const left = index + 1 < count ? index : index - 1;
  const item = (position: number): TargetNode =>
    locateNode(source, [...parentPath, 'children', position]);

  return (
    left >= 0 &&
    BLANK_BETWEEN.test(source.text.slice(item(left).end, item(left + 1).start))
  );
}

/** a list marker: a bullet, or up to nine digits with a delimiter */
const MARKER = /^(?:[-*+]|\d{1,9}[.)])$/;

/**
 * reads the list marker new item content takes: the target item's own, or
 * the first sibling's that can be read
 * @param source parsed source of the batch
 * @param target list item
 * @returns the bullet, or the number with its delimiter
 * @throws {PatchError} `unsupported` when no item of the list gives a marker
 */
function findMarker(source: PatchSource, target: TargetNode): string {
  const parentPath = getParentPath(target.path);
  const siblings = getChildren(locateNode(source, parentPath).node);
  const marker = [target.node, ...siblings]
    .map((item) => readMarker(source, item))
    .find((candidate) => MARKER.test(candidate));

  if (marker === undefined) {
    throw new PatchError(
      'unsupported',
      'No item of the list gives a marker for the new item.',
    );
  }

  return marker;
}

/**
 * reads the marker of a list item, after any annotation line above it or
 * annotation before it on its line
 * @param source parsed source of the batch
 * @param item list item
 * @returns the text from the marker's start to the first space or tab
 */
function readMarker(source: PatchSource, item: MdcxNode<string>): string {
  const { text } = source;
  const { start } = offsetsOf(item.range);
  const readLine = (offset: number): string =>
    text.slice(offset, findLineEnd(text, offset)).replace(/^[ \t>]*/, '');
  const line = readLine(start);
  const body = line.startsWith('::')
    ? readLine(skipLineBreak(text, findLineEnd(text, start)))
    : line;

  return body.slice(0, body.search(/[ \t]|$/));
}
