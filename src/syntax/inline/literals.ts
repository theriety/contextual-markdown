import entities from './entities.json' with { type: 'json' };

const HEX_PREFIX_LENGTH = 3;

const HEX_RADIX = 16;

const DECIMAL_RADIX = 10;

const MAX_CODE_POINT = 0x10_ff_ff;

const SURROGATE_START = 0xd8_00;

const SURROGATE_END = 0xdf_ff;

const NAMED_ENTITIES: Readonly<Record<string, string>> = entities;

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
