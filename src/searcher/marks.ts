import { isTextBlock, isTextLeaf, readOwnText } from '#selector/text';
import { getChildren, isNativeNode } from '#tree';

import type { Occurrence, TextFinder } from '#selector/text';

import type { JsonValue, MdcxNode, SourceRange } from '#types';

/** a phrasing node holding text as its value */
type Leaf = Extract<MdcxNode<string>, { value: string }>;

/** where an occurrence starts in the source */
interface Position {
  readonly line?: number;
  readonly col?: number;
}

/**
 * builds a mark around matched content
 * @param term index of the matching pattern
 * @param position where the occurrence starts, when known
 * @param children matched content
 * @returns an `mdcx:mark` inline node
 */
export function createMark(
  term: number,
  position: Position,
  children: Array<MdcxNode<string>>,
): MdcxNode<string> {
  const attributes: Record<string, JsonValue> = { term };

  if (position.line !== undefined) {
    attributes.line = position.line;
  }

  if (position.col !== undefined) {
    attributes.col = position.col;
  }

  return {
    type: 'mark',
    kind: 'mdcx',
    form: 'inline',
    attributes,
    children,
  } as MdcxNode<string>;
}

/**
 * marks every occurrence in the text blocks of a copied node
 * @param node copy that still carries source ranges
 * @param find finder of the occurrences to mark
 * @returns the node with each occurrence's pieces wrapped in marks
 */
export function markText(
  node: MdcxNode<string>,
  find: TextFinder,
): MdcxNode<string> {
  const own = isTextBlock(node) ? readOwnText(node) : undefined;
  const occurrences = own === undefined ? [] : find(own.text);

  if (occurrences.length > 0) {
    return {
      ...node,
      children: markPhrasing(getChildren(node), occurrences, { offset: 0 }),
    } as MdcxNode<string>;
  }

  return 'children' in node
    ? ({
        ...node,
        children: getChildren(node).map((child) => markText(child, find)),
      } as MdcxNode<string>)
    : node;
}

/**
 * marks occurrences among phrasing nodes, reading them in the order
 * `readOwnText` does
 * @param nodes children of a text block or of an inline node in it
 * @param occurrences spans of the block's own text to mark
 * @param cursor where the next node's text starts, advanced while reading
 * @param cursor.offset offset in the block's own text
 * @returns the nodes with marks
 */
function markPhrasing(
  nodes: ReadonlyArray<MdcxNode<string>>,
  occurrences: readonly Occurrence[],
  cursor: { offset: number },
): Array<MdcxNode<string>> {
  return nodes.flatMap((node): Array<MdcxNode<string>> => {
    if (isTextLeaf(node)) {
      const start = cursor.offset;

      cursor.offset += node.value.length;

      return markLeaf(node, start, occurrences);
    }

    if (node.type === 'break') {
      cursor.offset += 1;

      return [node];
    }

    return [
      'children' in node
        ? ({
            ...node,
            children: markPhrasing(getChildren(node), occurrences, cursor),
          } as MdcxNode<string>)
        : node,
    ];
  });
}

/**
 * marks the parts of one leaf that occurrences cover: plain text splits
 * around each piece, and any other leaf is marked whole
 * @param leaf text, code span or inline math
 * @param start offset of the leaf's value in the block's own text
 * @param occurrences occurrences in the block's own text
 * @returns the leaf, or the pieces it splits into
 */
function markLeaf(
  leaf: Leaf,
  start: number,
  occurrences: readonly Occurrence[],
): Array<MdcxNode<string>> {
  const end = start + leaf.value.length;
  const covering = occurrences.filter(
    (occurrence) => occurrence.start < end && occurrence.end > start,
  );
  const [first] = covering;

  if (first === undefined) {
    return [leaf];
  }

  if (leaf.type !== 'text' || !isNativeNode(leaf)) {
    return [createMark(first.term, locate(leaf, 0, true), [leaf])];
  }

  const parts: Array<MdcxNode<string>> = [];
  let offset = 0;

  for (const occurrence of covering) {
    const from = Math.max(occurrence.start - start, 0);
    const to = Math.min(occurrence.end - start, leaf.value.length);

    if (from > offset) {
      parts.push({ type: 'text', value: leaf.value.slice(offset, from) });
    }

    parts.push(
      createMark(occurrence.term, locate(leaf, from, false), [
        { type: 'text', value: leaf.value.slice(from, to) },
      ]),
    );
    offset = to;
  }

  if (offset < leaf.value.length) {
    parts.push({ type: 'text', value: leaf.value.slice(offset) });
  }

  return parts;
}

/**
 * finds where a position in a leaf's value stands in the source; the line
 * holds while the value has a line break for each source line, and the
 * column only while the value is its source verbatim
 * @param leaf leaf that may carry its source range
 * @param offset position in the leaf's value
 * @param isWhole whether the leaf is marked whole, so the position is its start
 * @returns the line and column that can be known
 */
function locate(leaf: Leaf, offset: number, isWhole: boolean): Position {
  const range: SourceRange | undefined = leaf.range;

  if (range === undefined) {
    return {};
  }

  // a code span's or application text's source wraps its value, so only a
  // one-line leaf's line is known
  if (isWhole) {
    return range.start.line === range.end.line
      ? { line: range.start.line }
      : {};
  }

  const breaks = leaf.value.split('\n').length - 1;
  const before = leaf.value.slice(0, offset).split('\n').length - 1;
  const isVerbatim =
    range.end.line === range.start.line &&
    leaf.value.length === range.end.column - range.start.column;

  return {
    ...(breaks === range.end.line - range.start.line && {
      line: range.start.line + before,
    }),
    ...(isVerbatim && { col: range.start.column + offset }),
  };
}
