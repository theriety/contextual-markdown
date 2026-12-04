import { createAnnotationProfileError, MAX_ANNOTATION_DEPTH } from './syntax';

import type { Attributes, JsonValue } from '#types';

import type { AnnotationContext } from '../annotation';

interface AnnotationValueValidationParams {
  value: unknown;
  context: AnnotationContext;
  seen: WeakSet<object>;
  depth?: number;
}

interface AnnotationArrayValidationParams extends AnnotationCollectionValidationParams {
  value: unknown[];
}

interface AnnotationObjectValidationParams extends AnnotationCollectionValidationParams {
  value: object;
}

interface AnnotationCollectionValidationParams {
  context: AnnotationContext;
  seen: WeakSet<object>;
  depth: number;
}

/**
 * validates a runtime annotation value as bounded, acyclic JSON data
 * @param params runtime annotation validation arguments
 * @param params.value value to validate
 * @param params.context annotation error context
 * @param params.seen active object ancestry
 * @param params.depth current collection depth
 */
export function validateAnnotationValue(
  params: AnnotationValueValidationParams,
): asserts params is AnnotationValueValidationParams & { value: JsonValue } {
  const { value, context, seen, depth = 1 } = params;

  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return;
  }

  if (typeof value === 'number') {
    if (
      !Number.isFinite(value) ||
      (Number.isInteger(value) && !Number.isSafeInteger(value))
    ) {
      throw createAnnotationProfileError({
        message: 'numbers must be finite and integers must be safe.',
        context,
      });
    }

    return;
  }

  if (typeof value !== 'object') {
    throw createAnnotationProfileError({
      message: 'values must be JSON-compatible.',
      context,
    });
  }

  if (depth > MAX_ANNOTATION_DEPTH) {
    throw createAnnotationProfileError({
      message: `collection depth exceeds the limit of ${MAX_ANNOTATION_DEPTH}.`,
      context,
    });
  }

  if (seen.has(value)) {
    throw createAnnotationProfileError({
      message: 'cyclic values are not allowed.',
      context,
    });
  }

  seen.add(value);

  if (Array.isArray(value)) {
    validateArray({ value, context, seen, depth });
  } else {
    validateObject({ value, context, seen, depth });
  }

  seen.delete(value);
}

/**
 * enforces semantic constraints on reserved annotation properties
 * @param annotations annotation mapping to validate
 * @param context annotation error context
 */
export function assertAnnotationNamedStrings(
  annotations: Attributes,
  context: AnnotationContext,
): void {
  // `kind`, `type`, and `ref` are valid application attribute names. `form`
  // remains reserved by the annotation grammar itself.
  for (const key of ['form']) {
    if (Object.hasOwn(annotations, key)) {
      throw createAnnotationProfileError({
        message: `property "${key}" is a structural selector and cannot occur in attributes.`,
        context,
      });
    }
  }
}

/**
 * validates one nested array value
 * @param params array validation parameters
 * @param params.value array to validate
 * @param params.context annotation error context
 * @param params.seen active object ancestry
 * @param params.depth current collection depth
 */
function validateArray({
  value,
  context,
  seen,
  depth,
}: AnnotationArrayValidationParams): void {
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') {
      continue;
    }

    if (
      typeof key !== 'string' ||
      !/^(?:0|[1-9]\d*)$/.test(key) ||
      Number(key) >= value.length
    ) {
      throw createAnnotationProfileError({
        message: 'arrays may contain only indexed JSON values.',
        context,
      });
    }

    const descriptor = Object.getOwnPropertyDescriptor(value, key);

    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) {
      throw createAnnotationProfileError({
        message: 'array values must be enumerable data properties.',
        context,
      });
    }
  }

  for (const item of value) {
    validateAnnotationValue({ value: item, context, seen, depth: depth + 1 });
  }
}

/**
 * validates one nested object value
 * @param params object validation parameters
 * @param params.value object to validate
 * @param params.context annotation error context
 * @param params.seen active object ancestry
 * @param params.depth current collection depth
 */
function validateObject({
  value,
  context,
  seen,
  depth,
}: AnnotationObjectValidationParams): void {
  const prototype = Object.getPrototypeOf(value) as unknown;

  if (prototype !== Object.prototype && prototype !== null) {
    throw createAnnotationProfileError({
      message: 'objects must be plain JSON objects.',
      context,
    });
  }

  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);

    if (
      typeof key !== 'string' ||
      !descriptor ||
      !('value' in descriptor) ||
      !descriptor.enumerable
    ) {
      throw createAnnotationProfileError({
        message: 'attributes must have enumerable string data properties.',
        context,
      });
    }
  }

  for (const [key, item] of Object.entries(value)) {
    if (key === '<<') {
      throw createAnnotationProfileError({
        message: 'merge keys are not allowed.',
        context,
      });
    }

    validateAnnotationValue({ value: item, context, seen, depth: depth + 1 });
  }
}
