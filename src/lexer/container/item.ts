import { recognizeBlocks } from '../block';
import {
  annotateEvent,
  assertCloser,
  readHeader,
  readOneLineTarget,
} from '../block/mdcx';
import { sliceView, getExtent } from '../source';

import { trimSpace } from '../whitespace';

import { readBody } from './body';

import { readMarker } from './marker';

import type { BlockHeader } from '../controls';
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

/** item marker line resolved through its optional annotation header */
interface ItemOpening {
  header: BlockHeader | null;
  /** line holding the list marker, confined to the target of a one-line header */
  line: SourceLine;
  /** index of the physical line holding the list marker */
  markerIndex: number;
  /** terminal closer of a one-line header, absent for other openings */
  closer?: string;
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

  const { header, markerIndex, line, current, closer } = recognized;
  // a one-line header confines the item body to its own inline target
  const owned = readBody(
    closer === undefined
      ? { ...input, index: markerIndex }
      : { ...input, lines: [line], index: 0 },
    current,
    line,
  );
  const content = buildContent(owned, context);
  let end = closer === undefined ? owned.end : index + 1;
  let event: BlockEvent = {
    type: 'listItem',
    ...content,
    view: getExtent(lines, index, end),
  };

  if (header) {
    event = annotateEvent(event, { ...header, type: undefined }, context);
    const closing = lines[end];

    if (closer !== undefined) {
      assertCloser(closer, header, { context, view: opening.view });
    } else if (closing?.view.text.startsWith(';;')) {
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
): (ItemOpening & { current: ListMarker }) | null {
  const resolved = readOpening(input, opening);

  if (!resolved) {
    return null;
  }

  const { header, line, closer } = resolved;

  if (header && header.type !== 'item' && (header.type || header.namespace)) {
    return null;
  }

  // an own-line header over an indented body annotates the whole list, and a
  // one-line `item` selector outside `common:` names an application block
  if (
    header &&
    (closer === undefined
      ? !initial && line.view.text.startsWith(' ')
      : header.type === 'item' && header.namespace !== 'common')
  ) {
    return null;
  }

  const current = readMarker(line.view.text);

  return !current ||
    (initial &&
      (current.ordered !== initial.ordered ||
        current.delimiter !== initial.delimiter))
    ? null
    : { ...resolved, current };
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
  const line = input.lines[index];
  const resolved = line && readOpening({ ...input, index }, line);

  return resolved ? readMarker(resolved.line.view.text) : null;
}

/**
 * locates the marker line behind an optional own-line or one-line header
 * @param input mapped source and shared parser context
 * @param opening existing source line at the input index
 * @returns the marker line, or null without a target line or one-line closer
 */
function readOpening(
  input: ListInput,
  opening: SourceLine,
): ItemOpening | null {
  const { lines, index, context } = input;
  const header =
    context.options.profile !== 'commonmark'
      ? readHeader(opening.view, context)
      : null;

  if (!header) {
    return { header, line: opening, markerIndex: index };
  }

  if (header.content < opening.view.text.length) {
    const oneLine = readOneLineTarget(opening, header);

    return (
      oneLine && {
        header,
        line: oneLine.target,
        markerIndex: index,
        closer: oneLine.closer,
      }
    );
  }

  const line = lines[index + 1];

  return line ? { header, line, markerIndex: index + 1 } : null;
}
