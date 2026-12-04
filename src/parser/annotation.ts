import { Document, Pair, Scalar, YAMLMap, YAMLSeq, parseDocument } from 'yaml';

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

import type { Node, Schema } from 'yaml';

import type { FlowMappingSpan } from '#lexer/mapping';

import type { SourcePosition, Attributes, JsonValue } from '#types';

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

const TOP_LEVEL_KEY_PRIORITY = new Map(
  ['kind', 'type', 'ref', 'title'].map((key, index) => [key, index]),
);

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
 * serializes one canonical MDCX Annotation Profile flow mapping
 * @param annotations semantic annotation object
 * @returns one single-line YAML flow mapping
 */
export function stringifyAnnotationMapping(annotations: Attributes): string {
  assertAnnotationNamedStrings(annotations, { name: 'Annotation' });

  return stringifyMapping(annotations);
}

/**
 * serializes root metadata with structural selector priorities
 * @param metadata validated document metadata
 * @returns single-line canonical YAML mapping
 */
export function stringifyDocumentMapping(metadata: Attributes): string {
  return stringifyMapping(metadata);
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

/**
 * serializes validated JSON data without JavaScript key enumeration ordering
 * @param annotations semantic mapping
 * @returns single-line canonical YAML mapping
 */
function stringifyMapping(annotations: Attributes): string {
  const context: AnnotationContext = { name: 'Annotation' };
  validateAnnotationValue({ value: annotations, context, seen: new WeakSet() });
  const document = new Document(undefined, { version: '1.2', schema: 'core' });
  document.contents = createFlowNode(annotations, document.schema, true);
  const source = document
    .toString({
      lineWidth: 0,
      defaultKeyType: 'PLAIN',
      defaultStringType: 'PLAIN',
      doubleQuotedAsJSON: true,
    })
    .trimEnd();

  return source;
}

/**
 * constructs flow syntax from validated JSON data
 * @param value semantic value
 * @param schema YAML scalar schema
 * @param isTopLevel whether document key priorities apply
 * @returns explicitly typed YAML syntax
 */
function createFlowNode(
  value: JsonValue,
  schema: Schema,
  isTopLevel = false,
): Node {
  if (value === null || typeof value !== 'object') {
    const scalar = new Scalar(value);

    if (typeof value === 'string' && /[\r\n]/.test(value)) {
      scalar.type = 'QUOTE_DOUBLE';
    }

    return scalar;
  }

  if (Array.isArray(value)) {
    const sequence = new YAMLSeq<Node>(schema);
    sequence.flow = true;
    sequence.items = value.map((item) => createFlowNode(item, schema));

    return sequence;
  }

  const mapping = new YAMLMap<Scalar<string>, Node>(schema);
  mapping.flow = true;
  mapping.items = Object.entries(value)
    .sort(([left], [right]) =>
      isTopLevel
        ? compareTopLevelKeys(left, right)
        : compareCodeUnits(left, right),
    )
    .map(([key, item]) => {
      const scalar = new Scalar(key);

      if (/[\r\n]/.test(key)) {
        scalar.type = 'QUOTE_DOUBLE';
      }

      return new Pair(scalar, createFlowNode(item, schema));
    });

  return mapping;
}

/**
 * compares top-level annotation keys by canonical priority
 * @param left first key
 * @param right second key
 * @returns sort order
 */
function compareTopLevelKeys(left: string, right: string): number {
  const leftPriority =
    TOP_LEVEL_KEY_PRIORITY.get(left) ?? TOP_LEVEL_KEY_PRIORITY.size;
  const rightPriority =
    TOP_LEVEL_KEY_PRIORITY.get(right) ?? TOP_LEVEL_KEY_PRIORITY.size;

  return leftPriority === rightPriority
    ? compareCodeUnits(left, right)
    : leftPriority - rightPriority;
}

/**
 * orders mapping keys consistently across environments
 * @param left first key
 * @param right second key
 * @returns UTF-16 code-unit ordering
 */
function compareCodeUnits(left: string, right: string): number {
  return Number(left > right) - Number(left < right);
}
