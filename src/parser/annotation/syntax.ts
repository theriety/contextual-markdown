import { isAlias, isScalar, isSeq, parseDocument } from 'yaml';

import { ParseError } from '../errors';

import type { ParsedNode, Scalar, YAMLMap, YAMLSeq } from 'yaml';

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

interface AnnotationNodeValidationParams {
  node: ParsedNode | null;
  depth: number;
  context: AnnotationContext;
}

interface AnnotationMappingValidationParams extends Omit<
  AnnotationCollectionValidationParams,
  'node'
> {
  node: YAMLMap.Parsed;
}

interface AnnotationSequenceValidationParams extends Omit<
  AnnotationCollectionValidationParams,
  'node'
> {
  node: YAMLSeq.Parsed;
}

interface AnnotationCollectionValidationParams {
  node: YAMLMap.Parsed | YAMLSeq.Parsed;
  depth: number;
  context: AnnotationContext;
}

interface AnnotationScalarValidationParams {
  node: Scalar.Parsed;
  context: AnnotationContext;
}

interface AnnotationNodeMetadataParams {
  node: ParsedNode;
  context: AnnotationContext;
}

/** maximum nested collection depth accepted by the annotation profile */
export const MAX_ANNOTATION_DEPTH = 16;

/**
 * validates source syntax from the controlled YAML Core parser
 *
 * both source callers subsequently pass converted values through readAttributes,
 * the authoritative JSON runtime boundary. This pass retains YAML-only metadata
 * checks and source-specific numeric diagnostics before conversion loses them
 * the lexer requires complete single-line flow mappings for annotations; valid
 * YAML cannot embed comments or block-style collections/scalars in that source
 * front matter separately permits those YAML spellings. Syntax restrictions
 * therefore belong to the source producers, not this shared value traversal
 * @param params annotation node validation arguments
 * @param params.node YAML node to validate
 * @param params.depth current collection depth
 * @param params.context annotation source context
 */
export function validateAnnotationNode(
  params: AnnotationNodeValidationParams,
): void {
  const { node, depth, context } = params;

  if (node === null) {
    return;
  }

  if (isAlias(node)) {
    throw createAnnotationProfileError({
      message: 'YAML aliases are not allowed.',
      context,
    });
  }

  if (isScalar(node)) {
    assertScalar({ node, context });

    return;
  }

  if (isSeq(node)) {
    validateSequence({ node, depth, context });

    return;
  }

  validateMapping({ node, depth, context });
}

/**
 * validates a YAML sequence and its values
 * @param params sequence node, depth, context,
 */
function validateSequence(params: AnnotationSequenceValidationParams): void {
  const { node, depth, context } = params;
  assertCollection(params);

  for (const item of node.items) {
    validateAnnotationNode({
      node: item,
      depth: depth + 1,
      context,
    });
  }
}

/**
 * validates a YAML mapping and its key-value pairs
 * @param params mapping node, depth, context,
 */
function validateMapping(params: AnnotationMappingValidationParams): void {
  const { node, depth, context } = params;
  assertCollection(params);

  for (const pair of node.items) {
    if (!isScalar(pair.key) || typeof pair.key.value !== 'string') {
      throw createAnnotationProfileError({
        message: 'mapping keys must be strings.',
        context,
      });
    }

    assertScalar({ node: pair.key, context });

    if (!isPlainStringKey(pair.key)) {
      throw createAnnotationProfileError({
        message: 'mapping keys must resolve to strings.',
        context,
      });
    }

    if (pair.key.value === '<<') {
      throw createAnnotationProfileError({
        message: 'YAML merge keys are not allowed.',
        context,
      });
    }

    validateAnnotationNode({
      node: pair.value,
      depth: depth + 1,
      context,
    });
  }
}

/**
 * validates one YAML scalar
 * @param params scalar node, annotation context,
 */
function assertScalar(params: AnnotationScalarValidationParams): void {
  const { node, context } = params;
  assertNoNodeMetadata({ node, context });
  const { value } = node;

  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw createAnnotationProfileError({
      message: 'numbers must be finite.',
      context,
    });
  }

  if (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    !Number.isSafeInteger(value) &&
    node.type === 'PLAIN'
  ) {
    throw createAnnotationProfileError({
      message:
        'contains an unsafe unquoted integer; quote it to preserve it as a string.',
      context,
    });
  }
}

/**
 * validates metadata and nesting for one collection
 * @param params collection node, depth, annotation context,
 */
function assertCollection(params: AnnotationCollectionValidationParams): void {
  const { node, depth, context } = params;
  assertNoNodeMetadata({ node, context });

  if (depth > MAX_ANNOTATION_DEPTH) {
    throw createAnnotationProfileError({
      message: `collection depth exceeds the limit of ${MAX_ANNOTATION_DEPTH}.`,
      context,
    });
  }
}

/**
 * rejects YAML metadata not supported by the semantic AST
 * @param params YAML node, annotation context,
 */
function assertNoNodeMetadata(params: AnnotationNodeMetadataParams): void {
  const { node, context } = params;

  if (node.tag) {
    throw createAnnotationProfileError({
      message: 'explicit YAML tags are not allowed.',
      context,
    });
  }

  if ('anchor' in node && node.anchor) {
    throw createAnnotationProfileError({
      message: 'YAML anchors are not allowed.',
      context,
    });
  }
}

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

/**
 * checks whether a plain YAML key resolves to a string under Core schema
 * @param key scalar mapping key
 * @returns whether the key resolves to a string
 */
function isPlainStringKey(key: Scalar): boolean {
  if (key.type !== 'PLAIN' || key.source === undefined) {
    return true;
  }

  const document = parseDocument(key.source, {
    version: '1.2',
    schema: 'core',
    merge: false,
    uniqueKeys: true,
  });

  return (
    isScalar(document.contents) && typeof document.contents.value === 'string'
  );
}
