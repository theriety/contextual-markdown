import {
  decodeString,
  isEscapable,
  normalizeIdentifier,
  readResource,
} from './literals';

import type { LiteralMatch } from './literals';

import type { LinkMatch } from './types';

/** source boundaries needed for link association resolution */
export interface LinkMatchParams {
  source: string;
  close: number;
  contentStart: number;
  hasBracketAfter: boolean;
  definitions: Pick<ReadonlySet<string>, 'has'>;
}

const MAX_LABEL_LENGTH = 999;

/**
 * resolves a balanced resource or document reference association
 * @param params bracket content and document definitions
 * @returns matched semantic association
 */
export function readLinkMatch(params: LinkMatchParams): LinkMatch | undefined {
  const { source, close, contentStart, hasBracketAfter, definitions } = params;
  const start = close + 1;

  if (source[start] === '(') {
    const resource = readResource(source, start);

    if (resource) {
      return resource;
    }
  }

  const explicit = readReferenceLabel(source, start);
  const referenceType = explicit
    ? explicit.value
      ? 'full'
      : 'collapsed'
    : 'shortcut';

  if (referenceType !== 'full' && hasBracketAfter) {
    return undefined;
  }

  const labelLength = close - contentStart;
  const label =
    explicit && explicit.value.length > 0
      ? explicit.value
      : labelLength <= MAX_LABEL_LENGTH
        ? source.slice(contentStart, close)
        : '';

  if (!label.trim()) {
    return undefined;
  }

  const identifier = normalizeIdentifier(label);

  if (!definitions.has(identifier)) {
    return undefined;
  }

  return {
    end: explicit?.end ?? start,
    label: decodeString(label),
    identifier,
    referenceType,
  };
}

/**
 * scans one bounded reference label without searching repeated suffixes
 * @param source complete inline source
 * @param start possible reference bracket
 * @returns raw label and end when complete
 */
function readReferenceLabel(
  source: string,
  start: number,
): LiteralMatch | undefined {
  if (source[start] !== '[') {
    return undefined;
  }

  let cursor = start + 1;

  while (cursor < source.length && cursor - start <= MAX_LABEL_LENGTH + 1) {
    const character = source[cursor];

    if (character === '\\' && isEscapable(source.charAt(cursor + 1))) {
      cursor += 2;
      continue;
    }

    if (character === '[') {
      return undefined;
    }

    if (character === ']') {
      return { value: source.slice(start + 1, cursor), end: cursor + 1 };
    }

    cursor++;
  }

  return undefined;
}
