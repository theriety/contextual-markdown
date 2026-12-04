import { ParseError } from '../errors';

import type { SourcePosition } from '#types';

import type { AnnotationContext } from '../annotation';

interface AnnotationPositionParams {
  context: AnnotationContext;
  offset?: number;
}

interface AnnotationProfileErrorParams {
  message: string;
  context: AnnotationContext;
  position?: SourcePosition;
}

/** maximum nested collection depth accepted by the annotation profile */
export const MAX_ANNOTATION_DEPTH = 16;

/**
 * creates a profile-violation error
 * @param params profile error details
 * @param params.message explanation of the violated rule
 * @param params.context annotation source context
 * @param params.position source position of the violation
 * @returns classified parse error
 */
export function createAnnotationProfileError(
  params: AnnotationProfileErrorParams,
): ParseError {
  const {
    message,
    context,
    position = getAnnotationPosition({ context }),
  } = params;

  return new ParseError(
    'MDCX_ANNOTATION_PROFILE_VIOLATION',
    `${context.name ?? 'Annotation'} ${message}`,
    position,
  );
}

/**
 * maps an offset within a lexically single-line mapping to source coordinates
 * @param params annotation source context and relative offset
 * @param params.context annotation source context
 * @param params.offset relative source offset
 * @returns absolute document position
 */
export function getAnnotationPosition(
  params: AnnotationPositionParams,
): SourcePosition {
  const { context, offset = 0 } = params;

  return {
    line: context.position?.line ?? 1,
    column: (context.position?.column ?? 1) + offset,
    offset: (context.position?.offset ?? 0) + offset,
  };
}
