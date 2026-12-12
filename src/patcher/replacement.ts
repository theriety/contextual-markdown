import { getChildren } from '#tree';

import { PatchError } from './errors';
import { getIndent, indentLines } from './indentation';
import { getLayout } from './layout';
import {
  findLineEnd,
  findLineStart,
  skipLineBreak,
  skipSpacesBack,
} from './lines';
import { getExtents, locateNode, offsetsOf } from './targets';

import type { NodePath } from '#tree';

import type {
  PatchSource,
  PlanningSource,
  ReplaceTextEdit,
  Splice,
  TargetNode,
} from './types';

/** columns of indentation that make a line indented code */
const CODE_INDENT = 4;

/**
 * replaces text that occurs exactly once inside one node's content, never
 * inside its annotation, continuing each new line in the container of the
 * block the text is in
 * @param source parsed source of the batch
 * @param target node whose content contains the text
 * @param edit the text to find and the text to write instead
 * @param edit.search text to find
 * @param edit.replacement text to write instead
 * @returns the splice writing the replacement
 * @throws {PatchError} `no-match` when the text occurs nowhere, `ambiguous` when it occurs several times
 */
export function replaceText(
  source: PlanningSource,
  target: TargetNode,
  edit: Pick<ReplaceTextEdit, 'search' | 'replacement'>,
): Splice {
  const { search, replacement } = edit;
  const { start, end } = measureContent(source, target);
  const scope = source.text.slice(start, end);
  // text inside a node the batch removes is not there to replace
  const removed = [...source.removed].map((key) =>
    offsetsOf(locateNode(source, JSON.parse(key) as NodePath).node.range),
  );
  const [index, ...others] = findAll(scope, search).filter((at) =>
    removed.every(
      (node) =>
        !(start + at < node.end && start + at + search.length > node.start),
    ),
  );

  if (index === undefined) {
    throw new PatchError(
      'no-match',
      'The text to replace occurs nowhere in the target.',
    );
  }

  if (others.length > 0) {
    throw new PatchError(
      'ambiguous',
      'The text to replace occurs several times in the target.',
    );
  }

  // every new line keeps the container prefix of the block the match is in
  const { newline } = source;
  const block = findBlock(source, target, start + index);
  const text = indentLines(
    replacement.split(/\r\n|\r|\n/).join(newline),
    `${getIndent(source, block)}${isIndentedCode(source, block) ? ' '.repeat(CODE_INDENT) : ''}`,
    newline,
  );

  return { start: start + index, end: start + index + search.length, text };
}

/**
 * lists the offsets of every occurrence of a text, overlapping ones included
 * @param scope text to search
 * @param search text to find
 * @returns the offsets in order
 */
function findAll(scope: string, search: string): number[] {
  const offsets: number[] = [];

  for (
    let at = scope.indexOf(search);
    at >= 0;
    at = scope.indexOf(search, at + 1)
  ) {
    offsets.push(at);
  }

  return offsets;
}

/**
 * finds the innermost block at or below a target that holds an offset
 * @param source parsed source of the batch
 * @param target node holding the offset
 * @param offset source offset of the replaced text
 * @returns the target, or the deepest flow, item, row or cell node around the offset
 */
function findBlock(
  source: PatchSource,
  target: TargetNode,
  offset: number,
): TargetNode {
  const index = getChildren(target.node).findIndex((child) => {
    const { start, end } = offsetsOf(child.range);

    return getLayout(child) !== 'phrasing' && start <= offset && offset < end;
  });

  return index < 0
    ? target
    : findBlock(
        source,
        locateNode(source, [...target.path, 'children', index]),
        offset,
      );
}

/**
 * checks whether a block is code written by indentation, whose every line
 * needs four more spaces than its container
 * @param source parsed source of the batch
 * @param block block holding replaced text
 * @returns whether the block is code without an opening fence
 */
function isIndentedCode(source: PatchSource, block: TargetNode): boolean {
  return (
    block.node.type === 'code' &&
    findOpener(source.text, {
      start: block.start,
      content: skipAnnotation(source, block),
    }) === undefined
  );
}

/**
 * measures the content of a node: its children, or its source after any annotation
 * @param source parsed source of the batch
 * @param target node to measure
 * @returns start and end offsets of the content
 */
export function measureContent(
  source: PatchSource,
  target: TargetNode,
): { start: number; end: number } {
  const children = getChildren(target.node);
  const [first] = children;
  const last = children.at(-1);

  if (first !== undefined && last !== undefined) {
    return {
      start: offsetsOf(first.range).start,
      end: offsetsOf(last.range).end,
    };
  }

  const label = measureLabel(source, target);

  if (label !== undefined) {
    return label;
  }

  const start = skipAnnotation(source, target);

  return target.node.type === 'code'
    ? measureCodeValue(source.text, {
        start: target.start,
        content: start,
        end: target.end,
      })
    : { start, end: target.end };
}

/**
 * measures the label of an inline leaf written in directive form, such as
 * `:[notes]{seen: true}`, whose annotation follows its content
 * @param source parsed source of the batch
 * @param target node to measure
 * @returns start and end offsets of the label, or nothing outside that form
 */
function measureLabel(
  source: PatchSource,
  target: TargetNode,
): { start: number; end: number } | undefined {
  const { text } = source;
  const { attributes, ref } = getExtents(source, target.node);
  const after = Math.min(
    attributes?.start.offset ?? target.end,
    ref?.start.offset ?? target.end,
  );
  const open = text.indexOf('[', target.start);

  // only an annotated node has a label; plain text such as `: bob [bob]`
  // after another inline is searched whole
  const isAnnotated = attributes !== undefined || ref !== undefined;

  return isAnnotated &&
    getLayout(target.node) === 'phrasing' &&
    text.charAt(target.start) === ':' &&
    text.charAt(after - 1) === ']' &&
    open >= 0 &&
    open < after
    ? { start: open + 1, end: after - 1 }
    : undefined;
}

/**
 * finds where a node's content starts, after any annotation
 * @param source parsed source of the batch
 * @param target node to measure
 * @returns offset after the annotation, or the node's start without one
 */
function skipAnnotation(source: PatchSource, target: TargetNode): number {
  const { attributes, ref } = getExtents(source, target.node);

  return Math.max(
    target.start,
    attributes?.end.offset ?? 0,
    ref?.end.offset ?? 0,
  );
}

/** a fence opening a code block, after at most three spaces of indentation */
const OPENER = /^ {0,3}(?:`{3,}|~{3,})/;

/**
 * narrows a code block to its value, between any opening fence line with its
 * info string and any closing fence line
 * @param text complete source
 * @param extent the block's source
 * @param extent.start offset of the block, at any annotation
 * @param extent.content offset after any annotation
 * @param extent.end offset after the block
 * @returns start and end offsets of the value
 */
function measureCodeValue(
  text: string,
  extent: { start: number; content: number; end: number },
): { start: number; end: number } {
  const { content, end } = extent;
  const opener = findOpener(text, extent);

  // an indented code block has no fence: its source is its value
  if (opener === undefined) {
    return { start: content, end };
  }

  const valueStart = skipLineBreak(text, findLineEnd(text, opener));
  const closer = findLineStart(text, end);
  const isClosed =
    closer > opener &&
    isClosingFence(
      text.slice(closer, end),
      text.slice(findLineStart(text, opener), findLineEnd(text, opener)),
    );

  return { start: valueStart, end: isClosed ? closer : end };
}

/**
 * checks whether a line closes a fenced code block: after the container
 * prefix the opening line has before its fence, at most three spaces and a
 * run of the opening fence's character at least as long as it, followed by
 * nothing but spaces
 * @param line the block's last line
 * @param opening the line opening the block
 * @returns whether the line is the closing fence rather than content
 */
function isClosingFence(line: string, opening: string): boolean {
  const at = opening.search(/[`~]/);
  const opener = opening.slice(at);
  const fence = opener.slice(
    0,
    opener.search(opener.startsWith('`') ? /[^`]|$/ : /[^~]|$/),
  );
  // a line of the block repeats each `>` of the opener's prefix, and may
  // write each of its other characters as a space
  const rest = [...opening.slice(0, at)].reduce(
    (text) => text.replace(/^[ \t>]/, ''),
    line,
  );
  const body = rest.replace(/^ {0,3}/, '');
  const closing = body.slice(0, skipSpacesBack(body, body.length));

  return (
    closing.startsWith(fence) &&
    [...closing].every((character) => character === fence.charAt(0))
  );
}

/**
 * finds the opening fence of a code block
 * @param text complete source
 * @param extent the block's source
 * @param extent.start offset of the block, at any annotation
 * @param extent.content offset after any annotation
 * @returns offset of the line opening the block, or nothing for indented code
 */
function findOpener(
  text: string,
  extent: { start: number; content: number },
): number | undefined {
  const { start, content } = extent;

  // an annotation above indented code reads as a paragraph, so annotated
  // code is fenced on the line below its annotation
  if (content > start) {
    return skipLineBreak(text, findLineEnd(text, content));
  }

  return OPENER.test(text.slice(start)) ? start : undefined;
}
