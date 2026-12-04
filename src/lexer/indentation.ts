import { createMappedView } from './source';

import type { SourceView } from './types';

const TAB_WIDTH = 4;

/**
 * counts indentation using CommonMark four-column tab stops
 * @param text current line text
 * @returns the resolved visual indentation and character width
 */
export function countIndentation(text: string): {
  columns: number;
  characters: number;
} {
  let columns = 0;
  let characters = 0;

  while (text[characters] === ' ' || text[characters] === '\t') {
    columns +=
      text[characters] === '\t' ? TAB_WIDTH - (columns % TAB_WIDTH) : 1;
    characters++;
  }

  return { columns, characters };
}

/**
 * consumes only the requested structural indentation
 * @param view mapped source region
 * @param columns visual indentation to consume
 * @param startColumn visual column before the mapped region
 * @returns the resolved remaining mapped source
 */
export function removeIndent(
  view: SourceView,
  columns: number,
  startColumn = 0,
): SourceView {
  const offsets: number[] = [];
  let count = 0;
  let index = 0;

  while (view.text[index] === ' ' || view.text[index] === '\t') {
    const width =
      view.text[index] === '\t'
        ? TAB_WIDTH - ((startColumn + count) % TAB_WIDTH)
        : 1;

    for (let part = 0; part < width; part++) {
      offsets.push(view.mapOffset(index));
    }

    count += width;
    index++;
  }

  const remaining = Math.max(0, count - columns);

  return createMappedView(' '.repeat(remaining) + view.text.slice(index), [
    ...offsets.slice(Math.min(columns, count)),
    ...Array.from({ length: view.text.length - index + 1 }, (_, part) =>
      view.mapOffset(index + part),
    ),
  ]);
}
