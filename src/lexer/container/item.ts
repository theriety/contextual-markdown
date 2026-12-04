import { recognizeBlocks } from '../block';
import { annotateEvent, assertCloser, readHeader } from '../block/mdcx';
import { sliceView, getExtent } from '../source';

import { trimSpace } from '../whitespace';

import { readBody } from './body';

import { readMarker } from './marker';

import type { BlockEvent, SourceContext, SourceLine } from '../types';

import type { ItemBody } from './body';

import type { ListInput } from './list';

import type { ListMarker } from './marker';

/** one item plus grouping information for the owning list */
interface ItemResult {
  event: BlockEvent;
  next: number;
  spread: boolean;
  marker: ListMarker;
}

/**
 * recognizes one complete item and validates its local annotation
 * @param input item opening and mapped document context
 * @param initial owning list's marker style
 * @param opening existing current source line
 * @returns the item and next line, or null at the list boundary
 */
export function readItem(
  input: ListInput,
  initial: ListMarker | undefined,
  opening: SourceLine,
): ItemResult | null {
  const { lines, index, context } = input;
  const recognized = readItemOpening(input, initial, opening);

  if (!recognized) {
    return null;
  }

  const { header, markerIndex, line, current } = recognized;
  const owned = readBody({ ...input, index: markerIndex }, current, line);
  const content = buildContent(owned, context);
  let end = owned.end;
  let event: BlockEvent = {
    type: 'listItem',
    ...content,
    view: getExtent(lines, index, end),
  };

  if (header) {
    event = annotateEvent(event, { ...header, type: undefined }, context);
    const closing = lines[end];

    if (closing?.view.text.startsWith(';;')) {
      assertCloser(closing.view.text, header, {
        context,
        view: closing.view,
      });
      end++;
      event = { ...event, view: getExtent(lines, index, end) };
    }
  }

  const following = readNextItem(
    { ...input, index: end },
    current.delimiter,
    owned.hasBlank,
  );

  return {
    event,
    next: following.next,
    spread: content.spread || following.spread,
    marker: current,
  };
}

/**
 * resolves an item header and marker before gathering its owned body
 * @param input mapped source and shared parser context
 * @param initial owning list marker, absent when starting a list
 * @param opening existing source line
 * @returns accepted marker context or null at a list boundary
 */
function readItemOpening(
  input: ListInput,
  initial: ListMarker | undefined,
  opening: SourceLine,
): {
  header: ReturnType<typeof readHeader>;
  markerIndex: number;
  line: SourceLine;
  current: ListMarker;
} | null {
  const { lines, index, context } = input;
  const header =
    context.options.profile !== 'commonmark'
      ? readHeader(opening.view, context)
      : null;

  if (header && header.type !== 'item' && (header.type || header.namespace)) {
    return null;
  }

  if (
    !initial &&
    header &&
    (header.content < opening.view.text.length ||
      lines[index + 1]?.view.text.startsWith(' '))
  ) {
    return null;
  }

  const markerIndex = header ? index + 1 : index;
  const line = lines[markerIndex];

  if (!line) {
    return null;
  }

  const current = readMarker(line.view.text);

  return !current ||
    (initial &&
      (current.ordered !== initial.ordered ||
        current.delimiter !== initial.delimiter))
    ? null
    : { header, markerIndex, line, current };
}

/**
 * resolves task state and child block separation inside one item
 * @param owned gathered item body
 * @param context shared parser context
 * @returns native list-item content fields
 */
function buildContent(
  owned: ItemBody,
  context: SourceContext,
): Pick<BlockEvent, 'children' | 'checked'> & { spread: boolean } {
  let isChecked: boolean | null = null;
  const body = [...owned.body];
  const first = body[0];

  if (context.options.profile !== 'commonmark' && first) {
    const task = /^\[([ xX])\](?:[ \t]+|$)/.exec(first.view.text);

    if (task) {
      isChecked = task[1] !== ' ';
      body[0] = { ...first, view: sliceView(first.view, task[0].length) };
    }
  }

  const children = recognizeBlocks(body, context);
  const isSpread =
    owned.hasInternalBlank &&
    children.some((child, index) => {
      const previous = children[index - 1];

      if (!previous) {
        return false;
      }

      const start = previous.view.mapOffset(previous.view.text.length);
      const end = child.view.mapOffset(0);

      return body.some(
        (part) =>
          !trimSpace(part.view.text) &&
          part.view.mapOffset(0) > start &&
          part.view.mapOffset(0) < end,
      );
    });

  return { children, checked: isChecked, spread: isSpread };
}

/**
 * retains list grouping across blank separators and matching following markers
 * @param input first line after the current item
 * @param delimiter owning list marker style
 * @param hasBlank whether a blank separator already occurred
 * @returns next item boundary and list spread contribution
 */
function readNextItem(
  input: ListInput,
  delimiter: string,
  hasBlank: boolean,
): { next: number; spread: boolean } {
  const { lines, index, context } = input;
  let following = index;

  while (following < lines.length && !trimSpace(lines[following]?.view.text)) {
    following++;
  }

  let end = index;
  let isSeparated = hasBlank;

  if (
    following > index &&
    readFollowingMarker(input, following)?.delimiter === delimiter
  ) {
    end = following;
    isSeparated = true;
  }

  return {
    next: end,
    spread:
      isSeparated &&
      readFollowingMarker({ lines, index, context }, end)?.delimiter ===
        delimiter,
  };
}

/**
 * recognizes a subsequent marker after optional item annotation controls
 * @param input mapped source and parser profile
 * @param index candidate opening line
 * @returns recognized following list marker
 */
function readFollowingMarker(
  input: ListInput,
  index: number,
): ListMarker | null {
  const { lines, context } = input;
  const line = lines[index];
  const header =
    context.options.profile !== 'commonmark' && line
      ? readHeader(line.view, context)
      : null;

  return readMarker(lines[index + (header ? 1 : 0)]?.view.text ?? '');
}
