import { parseAnnotationMapping } from '#parser/annotation';
import { ParseError } from '#parser/errors';

import { findFlowMappingEnd } from './mapping';

import type { Attributes, SourcePosition } from '#types';

import type { SourceContext, SourceView } from './types';

/**
 * reads the balanced attribute mapping that may open a header suffix
 * @param view current header line and original boundaries
 * @param start offset where a mapping would open
 * @param context shared original source coordinates
 * @returns parsed attributes and the offset after the mapping, or nothing when no mapping opens there
 * @throws {ParseError} when the mapping is unclosed or invalid
 */
export function readHeaderMapping(
  view: SourceView,
  start: number,
  context: SourceContext,
): { attributes: Attributes; end: number } | undefined {
  const { text } = view;

  if (text[start] !== '{') {
    return undefined;
  }

  const getPosition = (offset: number): SourcePosition =>
    context.locate(
      view.mapOffset(start + offset),
      view.mapOffset(start + offset),
    ).start;
  const end = findFlowMappingEnd({
    source: text,
    startIndex: start,
    options: { position: getPosition(0) },
  });

  if (end === null) {
    throw new ParseError(
      'MDCX_ANNOTATION_INVALID',
      'Unclosed block attribute mapping.',
      getPosition(0),
    );
  }

  return {
    attributes: parseAnnotationMapping({
      mapping: end,
      context: { name: 'Block annotation', position: getPosition(0) },
      getPosition,
    }),
    end: end.end,
  };
}
