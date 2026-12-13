import { writesEveryType } from '../metadata';
import { escapePlainText } from '../text';

import type { MdcxPhrasingContent } from '#types';

import type { TextNeighbours } from '../text';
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
 * @param neighbours whether inline content precedes and follows the run on its lines, and whether a reference label precedes it
 * @returns escaped source retaining every decoded character
 */
export function writePlainText(
  value: string,
  context: WriterContext,
  neighbours: TextNeighbours,
): string {
  const { isAfterLabel, ...edges } = neighbours;
  const lineBreaks = context.isInParagraph ? edges : undefined;

  if (context.profile !== 'commonmark') {
    return escapePlainText(value, {
      preserveSpaces: !writesEveryType(context),
      lineBreaks,
      isAfterLabel,
    });
  }
  if (context.formattingCandidate === 0 || context.formattingCandidate === 1) {
    return escapePlainText(value, { lineBreaks, isAfterLabel });
  }
  const escaped = escapePlainText(value, { lineBreaks, isAfterLabel });

  return escaped.replace(
    /^[A-Za-z0-9]|[A-Za-z0-9]$/g,
    (character) => `&#${character.codePointAt(0)!};`,
  );
}
