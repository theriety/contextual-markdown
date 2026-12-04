/** source boundaries and marker for a complete delimiter run */
interface DelimiterRunParams {
  readonly source: string;
  readonly start: number;
  readonly marker: string;
}

/** opening and closing roles after Unicode flanking rules */
interface DelimiterRun {
  readonly end: number;
  readonly length: number;
  readonly canOpen: boolean;
  readonly canClose: boolean;
}

const LOW_SURROGATE_START = 0xdc_00;

const LOW_SURROGATE_END = 0xdf_ff;

/**
 * indexes matching backtick runs in one reverse pass
 * @param source source text
 * @returns closing backtick offset indexed by each possible opening offset
 */
export function indexMatchingBackticks(source: string): Map<number, number> {
  const runs: Array<{ start: number; length: number }> = [];

  for (let cursor = 0; cursor < source.length; cursor++) {
    if (source[cursor] !== '`') {
      continue;
    }

    const start = cursor;

    while (source[cursor + 1] === '`') {
      cursor++;
    }

    runs.push({ start, length: cursor - start + 1 });
  }

  const nextStartByLength = new Map<number, number>();
  const closingOffsetByOpeningOffset = new Map<number, number>();
  runs.reverse();

  for (const run of runs) {
    for (let offset = 0; offset < run.length; offset++) {
      const end = nextStartByLength.get(run.length - offset);

      if (end !== undefined) {
        closingOffsetByOpeningOffset.set(run.start + offset, end);
      }
    }

    nextStartByLength.set(run.length, run.start);
  }

  return closingOffsetByOpeningOffset;
}

/**
 * calculates delimiter roles without changing source or scanner state
 * @param params source run and its marker
 * @returns opening and closing eligibility under Unicode flanking rules
 */
export function inspectDelimiterRun(params: DelimiterRunParams): DelimiterRun {
  const { source, start, marker } = params;
  let end = start;

  while (source[end] === marker) {
    end++;
  }

  const before = getCharacterBefore(source, start);
  const after = getCharacterAfter(source, end);
  const isBeforeSpace = before === '' || /\s/u.test(before);
  const isAfterSpace = after === '' || /\s/u.test(after);
  const isBeforePunctuation = /[\p{P}\p{S}]/u.test(before);
  const isAfterPunctuation = /[\p{P}\p{S}]/u.test(after);
  const canOpen =
    !isAfterSpace &&
    (!isAfterPunctuation || isBeforeSpace || isBeforePunctuation);
  const canClose =
    !isBeforeSpace &&
    (!isBeforePunctuation || isAfterSpace || isAfterPunctuation);

  return {
    end,
    length: end - start,
    canOpen:
      marker === '_' ? canOpen && (!canClose || isBeforePunctuation) : canOpen,
    canClose:
      marker === '_' ? canClose && (!canOpen || isAfterPunctuation) : canClose,
  };
}

/**
 * reads the preceding Unicode code point
 * @param source source text
 * @param offset source character boundary
 * @returns preceding code point, or an empty string at the source start
 */
export function getCharacterBefore(source: string, offset: number): string {
  const low = source.codePointAt(offset - 1) ?? 0;

  return low >= LOW_SURROGATE_START && low <= LOW_SURROGATE_END
    ? source.slice(offset - 2, offset)
    : source.slice(offset - 1, offset);
}

/**
 * reads the following Unicode code point
 * @param source source text
 * @param offset source character boundary
 * @returns following code point, or an empty string at the source end
 */
export function getCharacterAfter(source: string, offset: number): string {
  const code = source.codePointAt(offset);

  return code === undefined ? '' : String.fromCodePoint(code);
}
