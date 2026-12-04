import { getExtent } from '../source';

import { readItem } from './item';

import type { BlockResult } from '../block';

import type {
  BlockEvent,
  BlockSource,
  SourceContext,
  SourceLine,
} from '../types';

/** mapped source and context shared by list recognition phases */
export interface ListInput {
  lines: readonly SourceLine[];
  index: number;
  context: SourceContext;
}

/**
 * groups list items and retains loose/tight structure
 * @param source existing current line and its shared source context
 * @returns the resolved list container or null
 */
export function readList(source: BlockSource): BlockResult | null {
  const { lines, index, context, line } = source;
  const input = { lines, index, context };
  const first = readItem(input, undefined, line);

  if (!first) {
    return null;
  }

  const initial = first.marker;
  const items: BlockEvent[] = [first.event];
  let cursor = first.next;
  let isSpread = first.spread;

  for (let opening = lines[cursor]; opening; opening = lines[cursor]) {
    const result = readItem({ ...input, index: cursor }, initial, opening);

    if (!result) {
      break;
    }

    items.push(result.event);
    isSpread ||= result.spread;
    cursor = result.next;
  }

  return {
    event: {
      type: 'list',
      listMarker: initial.delimiter,
      ordered: initial.ordered,
      start: initial.ordered ? initial.start : undefined,
      spread: isSpread,
      children: items,
      view: getExtent(lines, index, cursor),
    },
    next: cursor,
  };
}
