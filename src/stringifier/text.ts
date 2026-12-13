import { StringifyError } from './errors';

/** ASCII punctuation, which a backslash may escape */
const PUNCTUATION = /[!-/:-@[-`{-~]/;

/**
 * encodes literal text without activating Markdown or MDCX punctuation
 * @param value decoded semantic text
 * @returns safe inline source
 */
export function escapeText(value: string): string {
  return encodeText(value, {
    isActive: (offset) => PUNCTUATION.test(value.charAt(offset)),
  });
}

/** where literal line breaks may stand in a plain text run */
export interface LineBreaks {
  /** whether the run may start with one, as when it follows inline content on its line */
  readonly leading: boolean;
  /** whether the run may end with one, as when inline content follows on the next line */
  readonly trailing: boolean;
}

/** what stands around a plain text run */
export interface TextNeighbours extends LineBreaks {
  /** whether the run follows a reference label, which a leading `:` would turn into a definition */
  readonly isAfterLabel: boolean;
}

/** characters that open syntax wherever they stand */
const ALWAYS_ACTIVE = /[\\`*_[\]<|~]/;

/** characters that open a block at the start of a line */
const LINE_OPENERS = /[#>+\-=$]/;

/** a character reference that `&` would start */
const ENTITY = /^&(?:#\d{1,7}|#[Xx][\dA-Fa-f]{1,6}|[A-Za-z][\dA-Za-z]{1,31});/;

/** the selector of an inline annotation whose bracket the next node may open */
const SELECTOR_TAIL = /^:(?:[A-Za-z][\w-]*(?::(?:[A-Za-z][\w-]*)?)?)?$/;

/** a heading's closing sequence that ends the value */
const CLOSING_SEQUENCE = /^#+[ \t]*$/;

/**
 * encodes plain text escaping only the characters that would otherwise open
 * Markdown or MDCX syntax where they stand
 * @param value decoded semantic text
 * @param options how the text may be written
 * @param options.preserveSpaces whether leading and trailing spaces stay literal instead of encoding as `&#32;`
 * @param options.lineBreaks where literal line breaks may stand, or nothing when every line break is encoded
 * @param options.isAfterLabel whether the text follows a reference label
 * @returns safe inline source
 */
export function escapePlainText(
  value: string,
  options: {
    preserveSpaces?: boolean;
    lineBreaks?: LineBreaks;
    isAfterLabel?: boolean;
  } = {},
): string {
  const { isAfterLabel = false, ...encoding } = options;

  return encodeText(value, {
    ...encoding,
    isActive: (offset) =>
      isActive(value, offset) ||
      (isAfterLabel && offset === 0 && value.startsWith(':')),
  });
}

/**
 * encodes text, escaping the punctuation a writer marks active, encoding
 * edge spaces, and line breaks wherever they may not stand
 * @param value decoded semantic text
 * @param options how the text may be written
 * @param options.isActive checks whether the punctuation at a position needs a backslash
 * @param options.preserveSpaces whether leading and trailing spaces stay literal instead of encoding as `&#32;`
 * @param options.lineBreaks where literal line breaks may stand, or nothing when every line break is encoded
 * @returns safe inline source
 * @throws {StringifyError} when the text holds a NUL character
 */
function encodeText(
  value: string,
  options: {
    isActive: (offset: number) => boolean;
    preserveSpaces?: boolean;
    lineBreaks?: LineBreaks;
  },
): string {
  if (value.includes('\0')) {
    throw new StringifyError(
      'Literal NUL is not representable in Markdown text.',
    );
  }

  const { isActive: needsEscape, preserveSpaces = false, lineBreaks } = options;
  let firstContent = 0;
  let lastContent = value.length;

  while (value[firstContent] === ' ') {
    firstContent++;
  }

  while (lastContent > firstContent && value[lastContent - 1] === ' ') {
    lastContent--;
  }

  const isLineBreak = (offset: number): boolean =>
    lineBreaks !== undefined &&
    value[offset] === '\n' &&
    value[offset - 1] !== '\n' &&
    (offset > 0 || lineBreaks.leading) &&
    (offset < value.length - 1 || lineBreaks.trailing);

  return value.replace(
    /[^\dA-Za-z\u{80}-\u{10FFFF}]/gu,
    (character, offset: number) => {
      if (character === ' ') {
        const isEdge = offset < firstContent || offset >= lastContent;
        const isBesideBreak =
          isLineBreak(offset - 1) || isLineBreak(offset + 1);

        return (isEdge && !preserveSpaces) || isBesideBreak ? '&#32;' : ' ';
      }

      if (/[\r\n\t]/.test(character)) {
        return isLineBreak(offset) ? '\n' : `&#${character.codePointAt(0)!};`;
      }

      return needsEscape(offset) ? `\\${character}` : character;
    },
  );
}

/**
 * checks whether a punctuation character would open syntax where it stands
 * @param value decoded semantic text
 * @param offset position of the character
 * @returns whether it needs a backslash
 */
function isActive(value: string, offset: number): boolean {
  const character = value.charAt(offset);
  const lineStart = value.lastIndexOf('\n', offset - 1) + 1;
  const before = value.slice(lineStart, offset);
  const rest = value.slice(offset);
  const isAtLineStart = /^[ \t]*$/.test(before);
  const isLast = offset === value.length - 1;

  switch (character) {
    case '&':
      return ENTITY.test(rest);
    case '!':
      return isLast;
    case ':':
      return value[offset + 1] === ':' || SELECTOR_TAIL.test(rest);
    case ';':
      return (
        value[offset - 1] === ';' ||
        value[offset + 1] === ';' ||
        offset === 0 ||
        isLast
      );
    case '{':
    case '(':
      return offset === 0;
    case '.':
    case ')':
      return /^[ \t]*\d{1,9}$/.test(before);
    case '#':
      return (
        isAtLineStart ||
        (CLOSING_SEQUENCE.test(rest) && /(?:^|[ \t])$/.test(before))
      );
    default:
      return (
        ALWAYS_ACTIVE.test(character) ||
        (isAtLineStart && LINE_OPENERS.test(character))
      );
  }
}
