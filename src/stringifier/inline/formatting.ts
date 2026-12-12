import { writesEveryType } from '../metadata';
import { escapeText } from '../text';

import type { MdcxPhrasingContent } from '#types';

import type { WriterContext } from '../types';

/**
 * selects distinct adjacent formatting markers in the native profile
 * @param node next semantic occurrence
 * @param context parent candidate preference
 * @param previousMarker preceding adjacent formatting marker
 * @returns marker preference or absence outside native formatting
 */
export function selectFormattingMarker(
  node: MdcxPhrasingContent<string>,
  context: WriterContext,
  previousMarker?: '*' | '_',
): '*' | '_' | undefined {
  if (
    (context.profile !== 'commonmark' && writesEveryType(context)) ||
    !['emphasis', 'strong'].includes(node.type)
  ) {
    return undefined;
  }

  return previousMarker === '*'
    ? '_'
    : previousMarker === '_'
      ? '*'
      : context.formattingMarker;
}

/**
 * keeps text edges punctuation-like so underscore delimiters remain eligible
 * @param value semantic text run
 * @param context active native candidate
 * @returns escaped source retaining every decoded character
 */
export function writePlainText(value: string, context: WriterContext): string {
  if (context.profile !== 'commonmark') {
    return escapeText(value, !writesEveryType(context));
  }
  if (context.formattingCandidate === 0 || context.formattingCandidate === 1) {
    return escapeText(value);
  }
  const escaped = escapeText(value);

  return escaped.replace(
    /^[A-Za-z0-9]|[A-Za-z0-9]$/g,
    (character) => `&#${character.codePointAt(0)!};`,
  );
}
