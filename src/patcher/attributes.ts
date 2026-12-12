import { isPhrasing } from '#tree';

import { PatchError } from './errors';
import { getIndent } from './indentation';
import { findLineStart } from './lines';
import { editFlowMapping, editFrontMatter } from './mapping';
import { getExtents, measureEmptyCell, offsetsOf } from './targets';

import type { MdcxNode } from '#types';

import type { AttributeChange } from './mapping';
import type { PatchSource, Splice, TargetNode } from './types';

/** container prefixes ending in a list marker followed by spaces */
const ITEM_OPENER = /^[ \t>]*(?:(?:[-+*]|\d{1,9}[.)]) +)+$/;

/** native block types a header line written above them annotates as a whole */
const HEADER_TARGETS = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'code',
  'math',
  'html',
  'listItem',
]);

/**
 * edits the attributes of one node in place
 * @param source parsed source of the batch
 * @param target node whose attributes change
 * @param changes attribute changes, applied in order
 * @returns the splices writing the changes
 * @throws {PatchError} `unsupported` when the node cannot carry attributes without rewriting its body
 */
export function editAttributes(
  source: PatchSource,
  target: TargetNode,
  changes: readonly AttributeChange[],
): Splice[] {
  const { node } = target;

  if (target.path.length === 0) {
    return [editDocumentAttributes(source, node, changes)];
  }

  const slot = getExtents(source, node).attributes;

  return slot === undefined
    ? annotate(source, target, changes)
    : [editMapping(source, { node, slot: offsetsOf(slot) }, changes)];
}

/**
 * edits the front matter, adding it when the source has none
 * @param source parsed source of the batch
 * @param root node whose front matter holds the document attributes
 * @param changes attribute changes, applied in order
 * @returns the splice writing the changes
 */
function editDocumentAttributes(
  source: PatchSource,
  root: MdcxNode<string>,
  changes: readonly AttributeChange[],
): Splice {
  const { newline } = source;
  const { frontMatter } = getExtents(source, root);

  if (frontMatter === undefined) {
    const body = changes.reduce(
      (text, change) => editFrontMatter(text, change, newline),
      '',
    );

    return {
      start: 0,
      end: 0,
      text: body === '' ? '' : `---${newline}${body}---${newline}`,
    };
  }

  const { start, end } = offsetsOf(frontMatter);

  return {
    start,
    end,
    text: changes.reduce(
      (text, change) => editFrontMatter(text, change, newline),
      source.text.slice(start, end),
    ),
  };
}

/**
 * edits the attribute mapping of an annotation, or writes one into its slot
 * @param source parsed source of the batch
 * @param annotation annotated node and the extent of its mapping
 * @param annotation.node annotated node
 * @param annotation.slot extent of the mapping, empty when the annotation has none
 * @param annotation.slot.start first offset of the mapping
 * @param annotation.slot.end offset after the mapping
 * @param changes attribute changes, applied in order
 * @returns the splice writing the changes
 */
function editMapping(
  source: PatchSource,
  annotation: { node: MdcxNode<string>; slot: { start: number; end: number } },
  changes: readonly AttributeChange[],
): Splice {
  const { node, slot } = annotation;
  const { text } = source;
  const isInline = text[slot.start - 1] === ']';
  const original = text.slice(slot.start, slot.end);
  let mapping = changes.reduce(editFlowMapping, original);

  if (
    mapping === '' &&
    original !== '' &&
    !canDropMapping(source, node, slot)
  ) {
    // the annotation would vanish with its mapping, so an empty one stays
    mapping = '{}';
  }

  if (mapping === '' && original !== '' && !isInline) {
    // a removed header mapping takes one separating space with it
    return /[ \t]/.test(text.charAt(slot.start - 1))
      ? { start: slot.start - 1, end: slot.end, text: '' }
      : { ...slot, text: '' };
  }

  if (original !== '' || mapping === '' || isInline) {
    return { ...slot, text: mapping };
  }

  // a new mapping in a block header keeps one space from its neighbours
  const before = text.charAt(slot.start - 1);
  const after = text.charAt(slot.end);

  return {
    ...slot,
    text: `${/^[ \t]?$/.test(before) ? '' : ' '}${mapping}${/^[ \t\r\n]?$/.test(after) ? '' : ' '}`,
  };
}

/**
 * checks whether an annotation remains once its mapping is removed
 * @param source parsed source of the batch
 * @param node annotated node
 * @param slot extent of the mapping
 * @param slot.start first offset of the mapping
 * @returns whether the annotation keeps a selector or reference without the mapping
 */
function canDropMapping(
  source: PatchSource,
  node: MdcxNode<string>,
  slot: { start: number },
): boolean {
  const { text } = source;

  if (getExtents(source, node).ref !== undefined) {
    return true;
  }

  // an anonymous inline annotation, `:[...]`, or a bare header, `::`, says
  // nothing once its mapping is gone
  return text[slot.start - 1] === ']'
    ? /^:(?:[A-Za-z][\w-]*:)?[A-Za-z][\w-]*\[/.test(
        text.slice(node.range?.start.offset),
      )
    : !/::[ \t]*$/.test(
        text.slice(findLineStart(text, slot.start), slot.start),
      );
}

/**
 * annotates a node written without an annotation
 * @param source parsed source of the batch
 * @param target node to annotate
 * @param changes attribute changes, applied in order
 * @returns the splices writing the annotation, none when no attribute results
 * @throws {PatchError} `unsupported` when no annotation can be added without rewriting the node's body
 */
function annotate(
  source: PatchSource,
  target: TargetNode,
  changes: readonly AttributeChange[],
): Splice[] {
  const mapping = changes.reduce(editFlowMapping, '');

  if (mapping === '') {
    return [];
  }

  const { text, newline } = source;
  const { node, start, end } = target;
  const prefix = text.slice(findLineStart(text, start), start);

  if (isPhrasing(node) && isBalanced(text.slice(start, end))) {
    return [
      { start, end: start, text: ':[' },
      { start: end, end, text: `]${mapping}` },
    ];
  }

  switch (node.type) {
    case 'tableRow':
      return [{ start, end: start, text: `:: ${mapping} ` }];
    case 'tableCell':
      // an empty cell takes its annotation in one splice
      return start === end
        ? [{ ...measureEmptyCell(source, target), text: ` :: ${mapping} ;; ` }]
        : [
            { start, end: start, text: `:: ${mapping} ` },
            { start: end, end, text: ' ;;' },
          ];
    default:
  }

  // a header line above an indented code block would join a paragraph with it
  const canHead =
    HEADER_TARGETS.has(node.type) &&
    !(node.type === 'code' && !/^(?:`{3,}|~{3,})/.test(text.slice(start)));

  if (canHead && /^[ \t>]*$/.test(prefix)) {
    return [{ start, end: start, text: `:: ${mapping}${newline}${prefix}` }];
  }

  // the first block of a list item takes its header on the marker line and
  // continues at the item's content indentation
  if (canHead && ITEM_OPENER.test(prefix)) {
    return [
      {
        start,
        end: start,
        text: `:: ${mapping}${newline}${getIndent(source, target)}`,
      },
    ];
  }

  throw new PatchError(
    'unsupported',
    `A ${node.type} written without an annotation cannot take attributes without rewriting its body.`,
  );
}

/**
 * checks that every bracket in an inline span is closed within it, so a
 * span wrapped in `:[...]` ends where it should; brackets inside code spans
 * and escaped brackets are literal
 * @param span inline source
 * @returns whether the unescaped brackets outside code balance
 */
function isBalanced(span: string): boolean {
  let depth = 0;
  let index = 0;

  while (index < span.length && depth >= 0) {
    const character = span.charAt(index);

    if (character === '\\') {
      index += 2;
    } else if (character === '`') {
      index = skipCodeSpan(span, index);
    } else {
      depth += { '[': 1, ']': -1 }[character] ?? 0;
      index++;
    }
  }

  return depth === 0;
}

/**
 * skips a code span opened by a backtick run, which a run of the same length closes
 * @param span inline source
 * @param start offset of the opening run
 * @returns offset after the closing run, or after the opening run when nothing closes it
 */
function skipCodeSpan(span: string, start: number): number {
  const length = span.slice(start).search(/[^`]|$/);
  const closer = new RegExp(`(?<!\`)\`{${length}}(?!\`)`, 'g');
  closer.lastIndex = start + length;
  const match = closer.exec(span);

  return (match?.index ?? start) + length;
}
