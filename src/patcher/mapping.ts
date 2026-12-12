import { isScalar, parseDocument } from 'yaml';

import { stringifyAnnotationMapping } from '#parser/annotation';

import { findLineEnd, findLineStart, skipLineBreak } from './lines';

import type { YAMLMap } from 'yaml';

import type { JsonValue } from '#types';

/** one attribute change applied inside a mapping */
export type AttributeChange =
  | { readonly key: string; readonly value: JsonValue }
  | { readonly key: string; readonly value?: never };

/** a mapping as parsed, every key and value carrying its source range */
type ParsedMap = YAMLMap.Parsed;

/** one entry of a parsed mapping */
type ParsedPair = ParsedMap['items'][number];

/** a source extent within a YAML text */
interface Extent {
  start: number;
  end: number;
}

/** attribute keys that hold structure, never attributes */
const RESERVED_KEYS = new Set(['kind', 'type', 'form', 'ref']);

/**
 * rejects a key that cannot name an attribute
 * @param key attribute key of an edit
 * @throws {TypeError} when the key is empty, not a string or a reserved structural selector
 */
export function checkAttributeKey(key: unknown): asserts key is string {
  if (typeof key !== 'string' || key === '') {
    throw new TypeError('An attribute key must be a nonempty string.');
  }

  if (RESERVED_KEYS.has(key)) {
    throw new TypeError(
      `"${key}" is a structural selector, not an attribute; it cannot be edited as one.`,
    );
  }
}

/**
 * writes one mapping entry the way `stringify` writes it
 * @param key attribute key
 * @param value attribute value
 * @returns `key: value` source and the value's own source
 */
export function serializeEntry(
  key: string,
  value: JsonValue,
): { entry: string; value: string } {
  const mapping = stringifyAnnotationMapping({ [key]: value });
  // the mapping holds this one entry
  const measured = parseFlowMap(mapping).items.map((pair) =>
    measurePair(mapping, pair),
  );

  return {
    entry: measured.map(({ start, end }) => mapping.slice(start, end)).join(''),
    value: measured
      .map(({ valueStart, end }) => mapping.slice(valueStart, end))
      .join(''),
  };
}

/**
 * applies one attribute change to a flow mapping in place, keeping every
 * other byte of the mapping
 * @param mapping `{...}` source, or an empty string when there is no mapping
 * @param change key to set to a value, or to delete when the value is absent
 * @returns the edited mapping source; empty when no attribute remains
 */
export function editFlowMapping(
  mapping: string,
  change: AttributeChange,
): string {
  if (mapping === '') {
    return 'value' in change && change.value !== undefined
      ? stringifyAnnotationMapping({ [change.key]: change.value })
      : '';
  }

  const map = parseFlowMap(mapping);
  const edited = editMap({ text: mapping, map }, change, { isBlock: false });

  // a mapping left without entries is dropped; the caller decides whether an
  // empty one has to stay
  return parseFlowMap(edited).items.length === 0 ? '' : edited;
}

/**
 * applies one attribute change to a front-matter body in place, keeping every
 * other byte, including comments and the layout of untouched entries
 * @param body YAML text between the front-matter fences
 * @param change key to set to a value, or to delete when the value is absent
 * @param newline line break written in the source
 * @returns the edited body
 */
export function editFrontMatter(
  body: string,
  change: AttributeChange,
  newline: string,
): string {
  // YAML reads no bare CR as a line break; a LF in its place keeps every offset
  const map = parseFrontMatterMap(
    newline === '\r' ? body.replaceAll('\r', '\n') : body,
  );

  if (map === null) {
    return 'value' in change && change.value !== undefined
      ? `${body}${serializeEntry(change.key, change.value).entry}${newline}`
      : body;
  }

  return editMap(
    { text: body, map },
    change,
    map.flow ? { isBlock: false } : { isBlock: true, newline },
  );
}

/**
 * applies one change to a parsed mapping within its source
 * @param mapping YAML source and the mapping parsed from it
 * @param mapping.text YAML source containing the mapping
 * @param mapping.map parsed mapping with source ranges
 * @param change key to set to a value, or to delete when the value is absent
 * @param layout mapping style and the line break for block entries
 * @param layout.isBlock whether entries sit on their own lines
 * @param layout.newline line break written in the source
 * @returns the edited source
 */
function editMap(
  mapping: { text: string; map: ParsedMap },
  change: AttributeChange,
  layout: { isBlock: true; newline: string } | { isBlock: false },
): string {
  const { text, map } = mapping;
  const pairs = map.items;
  const index = pairs.findIndex(
    ({ key }) => isScalar(key) && key.value === change.key,
  );
  const pair = pairs[index];

  if (!('value' in change) || change.value === undefined) {
    if (pair === undefined) {
      return text;
    }

    const removed = layout.isBlock
      ? measureLines(text, measurePair(text, pair))
      : measureFlowRemoval(text, pairs, pair);

    return splice(text, removed, '');
  }

  const written = serializeEntry(change.key, change.value);

  if (pair !== undefined) {
    const { start, end, keyEnd, valueStart } = measurePair(text, pair);

    // a value written on its own lines (a block collection) moves up beside
    // its key, since the replacement is always a single-line flow value
    return valueStart === undefined ||
      text.slice(keyEnd, valueStart).includes('\n')
      ? splice(
          text,
          { start, end },
          `${text.slice(start, keyEnd)}: ${written.value}`,
        )
      : splice(text, { start: valueStart, end }, written.value);
  }

  if (layout.isBlock) {
    // a block mapping holds an entry, as one without any parses as nothing
    const end = Math.max(
      ...pairs.map((entry) => measureLines(text, measurePair(text, entry)).end),
    );

    return splice(
      text,
      { start: end, end },
      `${written.entry}${layout.newline}`,
    );
  }

  const last = pairs.at(-1);

  if (last === undefined) {
    const [start, end] = map.range;

    return splice(text, { start, end }, `{ ${written.entry} }`);
  }

  const { end } = measurePair(text, last);

  return splice(text, { start: end, end }, `, ${written.entry}`);
}

/**
 * measures the extent one flow entry and a separating comma occupy
 * @param text mapping source
 * @param pairs every entry of the mapping
 * @param pair entry to remove
 * @returns the extent to remove
 */
function measureFlowRemoval(
  text: string,
  pairs: readonly ParsedPair[],
  pair: ParsedPair,
): Extent {
  const index = pairs.indexOf(pair);
  const own = measurePair(text, pair);
  const next = pairs[index + 1];
  const previous = pairs[index - 1];

  if (next !== undefined) {
    return { start: own.start, end: measurePair(text, next).start };
  }

  if (previous !== undefined) {
    return { start: measurePair(text, previous).end, end: own.end };
  }

  // the only entry leaves an empty mapping; a mapping keeps its braces so
  // whether it remains is the caller's decision
  return own;
}

/**
 * measures the source of one entry from its key to the end of its value
 * @param text YAML source
 * @param pair parsed entry with source ranges, when one exists
 * @returns entry extent, key end, and the value start when a value is written
 */
function measurePair(
  text: string,
  pair: ParsedPair,
): Extent & { keyEnd: number; valueStart?: number } {
  const [start, keyEnd] = pair.key.range;

  // a key written alone, as in `{flag}`, has neither separator nor value
  if (pair.value === null) {
    return { start, end: keyEnd, keyEnd };
  }

  const separator = text.indexOf(':', keyEnd) + 1;
  const [valueStart, valueEnd] = pair.value.range;
  const end = Math.max(trimEnd(text, valueEnd), separator);

  return {
    start,
    end,
    keyEnd,
    // an empty value, as in `key:`, has no source of its own to replace
    ...(valueStart >= separator && valueStart < end && { valueStart }),
  };
}

/**
 * widens an extent to the whole lines it occupies, with the final line break
 * @param text YAML source
 * @param extent extent within the source
 * @returns the widened extent
 */
function measureLines(text: string, extent: Extent): Extent {
  return {
    start: findLineStart(text, extent.start),
    end: skipLineBreak(text, findLineEnd(text, extent.end)),
  };
}

/**
 * moves an end offset back over trailing whitespace and line breaks
 * @param text source
 * @param end end offset
 * @returns the end of the last non-blank character
 */
function trimEnd(text: string, end: number): number {
  let cursor = end;

  while (cursor > 0 && /\s/.test(text.charAt(cursor - 1))) {
    cursor--;
  }

  return cursor;
}

/**
 * replaces one extent of a text
 * @param text original text
 * @param extent extent to replace
 * @param replacement new text
 * @returns the edited text
 */
function splice(text: string, extent: Extent, replacement: string): string {
  return `${text.slice(0, extent.start)}${replacement}${text.slice(extent.end)}`;
}

/** YAML options matching the MDCX parser's, with source ranges kept */
const YAML_OPTIONS = {
  version: '1.2',
  schema: 'core',
  keepSourceTokens: true,
} as const;

/**
 * parses a front-matter body with source ranges
 * @param text YAML source of a front matter the MDCX parser accepted
 * @returns the mapping, or null for a body of comments only
 */
function parseFrontMatterMap(text: string): ParsedMap | null {
  // the MDCX parser accepts only a mapping or nothing as front matter
  return parseDocument<ParsedMap>(text, YAML_OPTIONS).contents;
}

/**
 * parses a flow mapping with source ranges
 * @param text `{...}` source the MDCX parser accepted or the writer produced
 * @returns the mapping
 */
function parseFlowMap(text: string): ParsedMap {
  // braces always enclose a mapping, so the document is never empty
  return parseDocument<ParsedMap, false>(text, YAML_OPTIONS).contents;
}
