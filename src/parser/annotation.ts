import type { SourcePosition } from '#types';

/** source context for annotation-profile errors */
export interface AnnotationContext {
  name?: string;
  position?: SourcePosition;
}
