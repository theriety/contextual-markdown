import entities from './entities.json' with { type: 'json' };

/** resolved literal with an exclusive source boundary */
export interface LiteralMatch {
  value: string;
  end: number;
}

/** balanced link resource */
export interface ResourceMatch {
  url: string;
  end: number;
  title?: string;
}

const MAX_ENTITY_LENGTH = 34;

const ASCII_SPACE = 32;

const MAX_DESTINATION_DEPTH = 128;

const HEX_PREFIX_LENGTH = 3;

const HEX_RADIX = 16;

const DECIMAL_RADIX = 10;

const MAX_CODE_POINT = 0x10_ff_ff;

const SURROGATE_START = 0xd8_00;

const SURROGATE_END = 0xdf_ff;

const NAMED_ENTITIES: Readonly<Record<string, string>> = entities;

const ESCAPABLE = /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]$/;

const REPLACEMENTS: Readonly<Record<number, number>> = {
  128: 8364,
  130: 8218,
  131: 402,
  132: 8222,
  133: 8230,
  134: 8224,
  135: 8225,
  136: 710,
  137: 8240,
  138: 352,
  139: 8249,
  140: 338,
  142: 381,
  145: 8216,
  146: 8217,
  147: 8220,
  148: 8221,
  149: 8226,
  150: 8211,
  151: 8212,
  152: 732,
  153: 8482,
  154: 353,
  155: 8250,
  156: 339,
  158: 382,
  159: 376,
};

/**
 * normalizes a reference association identifier
 * @param label raw reference label
 * @returns case-folded whitespace-normalized identifier
 */
export function normalizeIdentifier(label: string): string {
  return label
    .trim()
    .replace(/[ \t\n\r]+/g, ' ')
    .toLowerCase()
    .toUpperCase()
    .toLowerCase();
}

/**
 * reads one character reference without searching an unbounded suffix
 * @param source inline source
 * @param start ampersand boundary
 * @returns decoded value and end when recognized
 */
export function readEntity(
  source: string,
  start: number,
): LiteralMatch | undefined {
  const match =
    /^&(?:#[xX][0-9a-fA-F]{1,6}|#\d{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/.exec(
      source.slice(start, start + MAX_ENTITY_LENGTH),
    );

  if (!match) {
    return undefined;
  }

  const value = decodeEntity(match[0]);

  return value === match[0]
    ? undefined
    : { value, end: start + match[0].length };
}

/**
 * scans a destination and optional title enclosed by link parentheses
 * @param source inline source
 * @param start opening parenthesis boundary
 * @returns balanced resource or ordinary Markdown failure
 */
export function readResource(
  source: string,
  start: number,
): ResourceMatch | undefined {
  let cursor = skipWhitespace(source, start + 1);
  const destination = readDestination(source, cursor);

  if (!destination) {
    return undefined;
  }

  cursor = destination.end;
  const whitespaceEnd = skipWhitespace(source, cursor);
  let title: string | undefined;

  if (whitespaceEnd > cursor && source[whitespaceEnd] !== ')') {
    const match = readTitle(source, whitespaceEnd);

    if (!match) {
      return undefined;
    }

    title = match.value;
    cursor = skipWhitespace(source, match.end);
  } else {
    cursor = whitespaceEnd;
  }

  return source[cursor] === ')'
    ? { url: destination.value, title, end: cursor + 1 }
    : undefined;
}

/**
 * scans a CommonMark link destination, including balanced parentheses
 * @param source complete source region
 * @param start resource boundary
 * @returns decoded destination and exclusive end
 */
export function readDestination(
  source: string,
  start: number,
): LiteralMatch | undefined {
  let cursor = start;

  if (source[cursor] === '<') {
    return readAngleDestination(source, start);
  }

  let depth = 0;

  while (cursor < source.length) {
    const character = source.charAt(cursor);

    if (isEscapeAt(source, cursor)) {
      cursor += 2;
      continue;
    }

    if (character.codePointAt(0)! <= ASCII_SPACE) {
      break;
    }

    if (character === ')' && depth === 0) {
      break;
    }

    switch (character) {
      case '(':
        depth++;
        break;
      case ')':
        depth--;
        break;
      default:
        break;
    }

    if (depth > MAX_DESTINATION_DEPTH) {
      return undefined;
    }

    cursor++;
  }

  return depth === 0
    ? { value: decodeString(source.slice(start, cursor)), end: cursor }
    : undefined;
}

/**
 * scans a quoted resource title with escape handling
 * @param source complete source region
 * @param start opening title delimiter
 * @returns decoded title and exclusive end
 */
export function readTitle(
  source: string,
  start: number,
): LiteralMatch | undefined {
  const opener = source[start];

  if (opener !== '"' && opener !== "'" && opener !== '(') {
    return undefined;
  }

  const closer = opener === '(' ? ')' : opener;

  for (let cursor = start + 1; cursor < source.length; cursor++) {
    const character = source[cursor];

    if (isEscapeAt(source, cursor)) {
      cursor++;
      continue;
    }

    if (character === closer) {
      return {
        value: decodeString(source.slice(start + 1, cursor)),
        end: cursor + 1,
      };
    }

    if (opener === '(' && character === '(') {
      return undefined;
    }

    if (character === '\n' && /^[ \t]*\n/.test(source.slice(cursor + 1))) {
      return undefined;
    }
  }

  return undefined;
}

/**
 * scans an angle-delimited destination without interpreting markup
 * @param source complete inline source
 * @param start opening angle boundary
 * @returns decoded destination and exclusive end
 */
function readAngleDestination(
  source: string,
  start: number,
): LiteralMatch | undefined {
  let cursor = start;
  cursor++;

  while (cursor < source.length) {
    const character = source[cursor];

    if (character === '>') {
      return {
        value: decodeString(source.slice(start + 1, cursor)),
        end: cursor + 1,
      };
    }

    if (character === '\n' || character === '<') {
      return undefined;
    }

    if (isEscapeAt(source, cursor)) {
      cursor++;
    }

    cursor++;
  }

  return undefined;
}

/**
 * decodes only recognized escapes and character references
 * @param source semantic source field
 * @returns decoded literal value
 */
export function decodeString(source: string): string {
  return source.replace(
    /\\[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]|&(?:#[xX][0-9a-fA-F]{1,6}|#\d{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/g,
    (value) => (value.startsWith('\\') ? value.slice(1) : decodeEntity(value)),
  );
}

/**
 * decodes a validated numeric or named reference
 * @param value literal value
 * @returns decoded character, replacement character, or unchanged unknown reference
 */
function decodeEntity(value: string): string {
  if (value[1] !== '#') {
    return NAMED_ENTITIES[value] ?? value;
  }

  const isHexadecimal = value[2]?.toLowerCase() === 'x';
  const code = Number.parseInt(
    value.slice(isHexadecimal ? HEX_PREFIX_LENGTH : 2, -1),
    isHexadecimal ? HEX_RADIX : DECIMAL_RADIX,
  );

  return code === 0 ||
    code > MAX_CODE_POINT ||
    (code >= SURROGATE_START && code <= SURROGATE_END)
    ? '\u{FFFD}'
    : String.fromCodePoint(REPLACEMENTS[code] ?? code);
}

/**
 * consumes permitted resource whitespace
 * @param source source text
 * @param start inclusive source boundary
 * @returns resolved source boundary
 */
function skipWhitespace(source: string, start: number): number {
  let cursor = start;

  while (cursor < source.length && /[ \t\n]/.test(source.charAt(cursor))) {
    cursor++;
  }

  return cursor;
}

/**
 * recognizes a source escape without decoding its value prematurely
 * @param source complete inline source
 * @param cursor possible backslash boundary
 * @returns whether punctuation is escaped
 */
function isEscapeAt(source: string, cursor: number): boolean {
  return source[cursor] === '\\' && isEscapable(source.charAt(cursor + 1));
}

/**
 * recognizes an escapable ASCII punctuation character
 * @param character candidate character
 * @returns whether a backslash removes its syntactic meaning
 */
export function isEscapable(character: string): boolean {
  return ESCAPABLE.test(character);
}
