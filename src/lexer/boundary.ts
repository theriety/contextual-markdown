import { findFlowMappingEnd } from './mapping';

/** cursor and active backtick run shared by inline boundary recognizers */
export interface InlineBoundaryState {
  index: number;
  ticks: number;
}

/**
 * advances past escapes, code runs and balanced mappings without decoding them
 * @param source original region text
 * @param index lexical cursor
 * @param ticks current code-span run
 * @returns the advanced state when an opaque region consumed source
 */
export function skipInlineOpaque(
  source: string,
  index: number,
  ticks: number,
): InlineBoundaryState | undefined {
  const character = source[index];

  if (!ticks && character === '\\') {
    return { index: index + 2, ticks };
  }

  if (character === '`') {
    let end = index;

    while (source[end] === '`') {
      end++;
    }

    const length = end - index;

    return {
      index: end,
      ticks: ticks ? (ticks === length ? 0 : ticks) : length,
    };
  }

  if (ticks) {
    return { index: index + 1, ticks };
  }

  if (character === '{') {
    const end = findFlowMappingEnd({
      source,
      startIndex: index,
      options: { isProbe: true },
    });

    if (end !== null) {
      return { index: end.end, ticks };
    }
  }

  return undefined;
}
