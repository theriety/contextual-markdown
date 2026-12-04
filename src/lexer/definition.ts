import {
  decodeString,
  normalizeIdentifier,
  isEscapable,
  readDestination,
} from '#syntax/inline/literals';

import { getExtent } from './source';

import { trimSpace } from './whitespace';

import type { LiteralMatch } from '#syntax/inline/literals';

import type { BlockResult } from './block';

import type { SourceContext, SourceLine } from './types';

/** definition label and its physical source boundary */
interface DefinitionLabel {
  label: string;
  line: number;
  column: number;
}

/** definition resource and exclusive consumed line boundary */
interface DefinitionResource {
  url: string;
  next: number;
  title?: string;
}

/** title value and exclusive consumed line boundary */
interface DefinitionTitle {
  value: string;
  next: number;
}

const MAXIMUM_LABEL_LENGTH = 999;

// accounts for three indentation spaces, the opener, and an escaped line ending
const LABEL_PREFIX_ALLOWANCE = 6;

/**
 * recognizes definitions before inline associations are resolved
 * @param lines physical source lines
 * @param index current line index
 * @param context shared parsing and source context
 * @returns the resolved definition or null
 */
export function readDefinition(
  lines: readonly SourceLine[],
  index: number,
  context: SourceContext,
): BlockResult | null {
  const line = lines[index];

  if (!line || !/^ {0,3}\[/.test(line.view.text)) {
    return null;
  }

  const target = readDefinitionLabel(lines, index);

  if (!target) {
    return null;
  }

  const { label } = target;
  const resource = readDefinitionResource(lines, target);

  if (!resource) {
    return null;
  }

  const identifier = normalizeIdentifier(label);
  const definition = {
    identifier,
    label: decodeString(label),
    url: resource.url,
    title: resource.title,
  };

  if (!context.definitions.has(identifier)) {
    context.definitions.set(identifier, definition);
  }

  return {
    event: {
      type: 'definition',
      definition,
      view: getExtent(lines, index, resource.next),
    },
    next: resource.next,
  };
}

/**
 * recognizes a bounded label without copying unrelated following lines
 * @param lines physical source lines
 * @param index opening definition line
 * @returns raw label and the position following its colon
 */
function readDefinitionLabel(
  lines: readonly SourceLine[],
  index: number,
): DefinitionLabel | null {
  const parts: string[] = [];
  let length = 0;

  for (
    let line = index, text = lines[line]?.view.text;
    text !== undefined;
    text = lines[++line]?.view.text
  ) {
    if (!trimSpace(text)) {
      return null;
    }

    parts.push(text);
    const source = parts.join('\n');
    const target = readLabel(source);

    if (target) {
      return {
        label: target.value,
        line,
        column: target.end - source.lastIndexOf('\n') - 1,
      };
    }

    length += text.length + 1;

    if (length > MAXIMUM_LABEL_LENGTH + LABEL_PREFIX_ALLOWANCE) {
      return null;
    }
  }

  return null;
}

/**
 * resolves the destination on its own physical line and an optional title
 * @param lines physical source lines
 * @param target boundary following the definition colon
 * @returns semantic resource and next line, or null for invalid trailing text
 */
function readDefinitionResource(
  lines: readonly SourceLine[],
  target: DefinitionLabel,
): DefinitionResource | null {
  const line = trimSpace(lines[target.line]?.view.text.slice(target.column))
    ? target.line
    : target.line + 1;
  const source = lines[line]?.view.text ?? '';
  const start = line === target.line ? target.column : 0;
  const cursor = skipHorizontalSpace(source, start);
  const destination = readDestination(source, cursor);

  if (!destination || destination.end === cursor) {
    return null;
  }

  const end = skipHorizontalSpace(source, destination.end);
  const candidate =
    end > destination.end || end === source.length
      ? readDefinitionTitle(lines, line, end)
      : null;

  if (!candidate && end !== source.length) {
    return null;
  }

  return {
    url: destination.value,
    title: candidate?.value,
    next: candidate?.next ?? line + 1,
  };
}

/**
 * scans only a candidate title before decoding its assembled text once
 * @param lines physical source lines
 * @param index destination line
 * @param start position after the destination and horizontal whitespace
 * @returns decoded whole-line title and next line, or null
 */
function readDefinitionTitle(
  lines: readonly SourceLine[],
  index: number,
  start: number,
): DefinitionTitle | null {
  const openingLine =
    start === lines[index]?.view.text.length ? index + 1 : index;
  const openingText = lines[openingLine]?.view.text ?? '';
  const openingColumn =
    openingLine === index ? start : skipHorizontalSpace(openingText, 0);
  const opener = openingText[openingColumn];

  if (opener !== '"' && opener !== "'" && opener !== '(') {
    return null;
  }

  const parts: string[] = [];

  for (
    let line = openingLine, text = lines[line]?.view.text;
    text !== undefined;
    text = lines[++line]?.view.text
  ) {
    if (!trimSpace(text)) {
      return null;
    }

    const columnStart = line === openingLine ? openingColumn + 1 : 0;
    const end = findTitleEnd(text, columnStart, opener);

    if (end === null) {
      return null;
    }

    if (end >= 0) {
      parts.push(text.slice(columnStart, end));

      return { value: decodeString(parts.join('\n')), next: line + 1 };
    }

    parts.push(text.slice(columnStart));
  }

  return null;
}

/**
 * recognizes the label grammar within its fixed character ceiling
 * @param source bounded line sequence containing the opening bracket
 * @returns raw label and colon boundary when complete
 */
function readLabel(source: string): LiteralMatch | null {
  let cursor = source.indexOf('[') + 1;
  const start = cursor;

  while (cursor < source.length && cursor - start <= MAXIMUM_LABEL_LENGTH) {
    if (source[cursor] === '\\') {
      cursor += 2;
      continue;
    }

    if (source[cursor] === '[') {
      return null;
    }

    if (source[cursor] === ']') {
      break;
    }

    cursor++;
  }

  if (source[cursor] !== ']' || source[cursor + 1] !== ':') {
    return null;
  }

  const value = source.slice(start, cursor);

  return normalizeIdentifier(value) ? { value, end: cursor + 2 } : null;
}

/**
 * finds a title terminator on one line while preserving escape state
 * @param source title line text
 * @param start content boundary on this line
 * @param opener title delimiter
 * @returns closing column, minus one for continuation, or null for invalid content
 */
function findTitleEnd(
  source: string,
  start: number,
  opener: string,
): number | null {
  const closer = opener === '(' ? ')' : opener;

  for (let cursor = start; cursor < source.length; cursor++) {
    const character = source[cursor];

    if (character === '\\' && isEscapable(source.charAt(cursor + 1))) {
      cursor++;
    } else if (character === closer) {
      return skipHorizontalSpace(source, cursor + 1) === source.length
        ? cursor
        : null;
    } else if (opener === '(' && character === '(') {
      return null;
    }
  }

  return -1;
}

/**
 * advances over horizontal resource spacing without crossing a physical line
 * @param source current line text
 * @param start initial character boundary
 * @returns first nonspace boundary or the end of the line
 */
function skipHorizontalSpace(source: string, start: number): number {
  let cursor = start;

  while (/[ \t]/.test(source[cursor] ?? 'x')) {
    cursor++;
  }

  return cursor;
}
