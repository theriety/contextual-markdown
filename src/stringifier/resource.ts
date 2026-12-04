import { decodeString, normalizeIdentifier } from '#syntax/inline/literals';

import { StringifyError } from './errors';
import { escapeText } from './text';

const MAX_REFERENCE_LABEL_LENGTH = 999;

/**
 * preserves raw association spelling instead of changing reference lookup
 * @param identifier normalized raw reference identifier
 * @param label decoded reference label
 * @returns validated reference source
 */
export function formatAssociationLabel(
  identifier: string,
  label = decodeString(identifier),
): string {
  const candidates = [
    label,
    restoreAssociationCase(identifier, label),
    identifier,
    escapeText(label),
  ];
  const source = candidates.find(
    (candidate) =>
      normalizeIdentifier(candidate) === identifier &&
      decodeString(candidate) === label,
  );

  if (source === undefined) {
    throw new StringifyError(
      'Reference identifier and decoded label have no supported common source spelling.',
    );
  }

  return validateAssociationSource(source);
}

/**
 * emits a destination without percent-encoding away its semantic value
 * @param url decoded destination
 * @returns ordinary destination or angle enclosure when required
 */
export function formatDestination(url: string): string {
  if (/[\r\n\0]/.test(url)) {
    throw new StringifyError(
      'Link destinations cannot contain NUL or line endings.',
    );
  }

  if (url !== '' && !/[\s<>]/.test(url)) {
    return url.replace(/[\\()]/g, String.raw`\$&`);
  }

  const escaped = url.replace(/[\\<> &\t]/g, (character) => {
    if (character === ' ') {
      return '&#32;';
    }

    return character === '\t' ? '&#9;' : `\\${character}`;
  });

  return `<${escaped}>`;
}

/**
 * emits an optional resource title with collision-safe quoting
 * @param title decoded title
 * @returns title suffix
 */
export function formatResourceTitle(title: string | null | undefined): string {
  return title === null || title === undefined ? '' : ` "${escapeText(title)}"`;
}

/**
 * restores plain-text casing while retaining normalized escape/entity spelling
 * @param identifier normalized raw association
 * @param label decoded association string
 * @returns candidate spelling checked by the caller
 */
function restoreAssociationCase(identifier: string, label: string): string {
  let cursor = 0;

  return identifier.replace(
    /\\[\s\S]|&(?:#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);|[\s\S]/g,
    (token) => {
      const decoded = decodeString(token);
      const target = label.slice(cursor, cursor + decoded.length);
      cursor += decoded.length;

      return token.length === 1 &&
        normalizeIdentifier(target) === normalizeIdentifier(token)
        ? target
        : token;
    },
  );
}

/**
 * validates structural association delimiters
 * @param label raw association spelling
 * @returns validated spelling
 */
function validateAssociationSource(label: string): string {
  if (
    label.trim() === '' ||
    label.length > MAX_REFERENCE_LABEL_LENGTH ||
    /[\r\0]/.test(label)
  ) {
    throw new StringifyError(
      'Reference labels must be nonempty, bounded, and use LF line endings.',
    );
  }

  for (let index = 0; index < label.length; index++) {
    if (label[index] === '\\') {
      index++;

      if (index === label.length) {
        throw new StringifyError(
          'A reference label cannot end in an unpaired backslash.',
        );
      }
    } else if (label[index] === '[' || label[index] === ']') {
      throw new StringifyError(
        'Reference association labels cannot contain unescaped brackets.',
      );
    }
  }

  return label;
}
