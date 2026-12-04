import { parseDocument } from 'yaml';

import { assertAnnotationNesting } from './annotation/nesting';

import {
  assertAnnotationNamedStrings,
  validateAnnotationValue,
} from './annotation/runtime';

import {
  createAnnotationProfileError,
  validateAnnotationNode,
} from './annotation/syntax';
import { ParseError } from './errors';

import type { FlowMappingSpan } from '#lexer/mapping';

import type { SourcePosition, Attributes } from '#types';

/** maximum nested collection depth accepted by the MDCX Annotation Profile */
export { MAX_ANNOTATION_DEPTH } from './annotation/syntax';

/** parameters for parsing one MDCX Annotation Profile flow mapping */
export interface ParseAnnotationMappingParams {
  mapping: FlowMappingSpan;
  context: AnnotationContext & { name: string };
  /** maps a boundary within the mapping through any consumed source prefixes */
  getPosition: (offset: number) => SourcePosition;
}

/** source context for annotation-profile errors */
export interface AnnotationContext {
  name?: string;
  position?: SourcePosition;
}

/**
 * parses one MDCX Annotation Profile flow mapping
 * @param params annotation source and error context
 * @param params.mapping lexically checked complete flow mapping including braces
 * @param params.context annotation source and error context
 * @param params.getPosition original-coordinate resolver for transformed source views
 * @returns validated JSON-compatible annotations
 */
export function parseAnnotationMapping(
  params: ParseAnnotationMappingParams,
): Attributes {
  const { mapping, context, getPosition } = params;
  assertAnnotationNesting({
    source: mapping.source,
    context,
    getPosition,
  });
  const document = parseDocument(mapping.source, {
    version: '1.2',
    schema: 'core',
    merge: false,
    uniqueKeys: true,
    stringKeys: true,
    strict: true,
    keepSourceTokens: true,
  });
  const yamlIssue = document.errors.at(0) ?? document.warnings.at(0);

  if (yamlIssue) {
    throw new ParseError(
      'MDCX_ANNOTATION_INVALID',
      `${context.name} is invalid YAML 1.2 Core: ${yamlIssue.message.replace(/ at line \d+, column \d+/, '')}`,
      getPosition(yamlIssue.pos[0]),
    );
  }

  validateAnnotationNode({ node: document.contents, depth: 1, context });
  const raw: unknown = document.toJS({ maxAliasCount: 0 });
  const annotations = readAttributes(raw, context);
  assertAnnotationNamedStrings(annotations, context);

  return annotations;
}

/**
 * validates and narrows parsed JSON mappings
 * @param value semantic value to inspect
 * @param context semantic source context
 * @returns validated typed attributes
 */
export function readAttributes(
  value: unknown,
  context: AnnotationContext = {},
): Attributes {
  const params = { value, context, seen: new WeakSet<object>() };
  validateAnnotationValue(params);
  const checked = params.value;

  if (
    checked === null ||
    typeof checked !== 'object' ||
    Array.isArray(checked)
  ) {
    throw createAnnotationProfileError({
      message: 'must be a mapping.',
      context,
    });
  }

  return checked;
}
