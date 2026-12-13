import { ParseError } from '#parser/errors';

import { validateAdapters } from './validation/adapters';

import type {
  BaseParseOptions,
  NodeKindResolutionContext,
  ParseOptions,
} from '#parser/types';

import type { ReadonlyJsonValue } from '#types';

/** optional explicit selector and parser-context fallback */
export interface NodeKindSelection {
  explicitKind?: string;
  fallback?: 'common' | 'custom' | 'html';
}

/**
 * validates configuration before source parsing
 * @param options optional processing configuration
 */
export function validateParseOptions(options: ParseOptions = {}): void {
  validateAdapters(options.adapters);
  if (options.defaultNodeKind !== undefined) {
    validateNodeKind(options.defaultNodeKind);
  }

  if (
    options.mode === 'recover' &&
    typeof options.onDiagnostic !== 'function'
  ) {
    throw new ParseError(
      'MDCX_RECOVERY_CONFIGURATION_INVALID',
      'Recovery requires an onDiagnostic callback.',
    );
  }
}

/**
 * resolves one recognized semantic construct without mutating caller data
 * @param context semantic source context
 * @param options optional processing configuration
 * @param selection explicit selector and contextual fallback
 * @returns validated semantic result
 */
export function resolveNodeKind(
  context: NodeKindResolutionContext,
  options: BaseParseOptions = {},
  selection: NodeKindSelection = {},
): string {
  const { explicitKind, fallback = 'custom' } = selection;

  if (explicitKind !== undefined) {
    validateNodeKind(explicitKind);

    return explicitKind;
  }

  const attributes = Object.freeze(
    Object.fromEntries(
      Object.entries(context.attributes).map(([key, value]) => [
        key,
        freezeValue(value),
      ]),
    ),
  );
  let result: string | undefined;

  try {
    result = options.resolveNodeKind?.(
      Object.freeze({
        ...context,
        attributes,
        defaultNodeKind: options.defaultNodeKind,
      }),
    );
  } catch (cause) {
    const error = new ParseError(
      'MDCX_NAMESPACE_RESOLUTION_FAILED',
      `Namespace resolver failed for ${context.type}.`,
    );
    error.cause = cause;
    throw error;
  }

  if (result !== undefined) {
    validateNodeKind(result);

    return result;
  }

  if (options.defaultNodeKind !== undefined) {
    validateNodeKind(options.defaultNodeKind);

    return options.defaultNodeKind;
  }

  return fallback;
}

/**
 * checks a namespace against the selector identifier grammar
 * @param value semantic value to inspect
 * @returns whether the value names a namespace
 */
export function isNodeKind(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]*$/.test(value);
}

/**
 * validates a namespace using the selector identifier grammar
 * @param value semantic value to inspect
 */
export function validateNodeKind(value: unknown): asserts value is string {
  if (!isNodeKind(value)) {
    throw new ParseError(
      'MDCX_NAMESPACE_INVALID',
      'Namespace must be a nonempty selector identifier.',
    );
  }
}

/**
 * clones nested resolver values before freezing them
 * @param value semantic value to inspect
 * @returns validated semantic result
 */
function freezeValue(value: ReadonlyJsonValue): ReadonlyJsonValue {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  return Array.isArray(value)
    ? Object.freeze(value.map(freezeValue))
    : Object.freeze(
        Object.fromEntries(
          Object.entries(value).map(([key, item]) => [key, freezeValue(item)]),
        ),
      );
}
