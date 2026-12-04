import { validateAdapters } from '#tree';

import { StringifyError } from './errors';

import type { StringifyOptions, WriterContext } from './types';

/**
 * resolves supported output controls once
 * @param options caller configuration
 * @returns immutable writer context
 */
export function createWriterContext(
  options: StringifyOptions = {},
): WriterContext {
  if (
    Object.keys(options).some(
      (key) =>
        !['profile', 'closingMarkers', 'includes', 'adapters'].includes(key),
    )
  ) {
    throw new StringifyError(
      'Unknown stringifier option. Use profile, closingMarkers, includes, and adapters only.',
    );
  }

  validateAdapters(options.adapters);

  const {
    adapters,
    profile = 'mdcx',
    closingMarkers = 'auto',
    includes = ['meta', 'reference', 'attributes', 'closing'],
  } = options;

  if (
    !['mdcx', 'commonmark'].includes(profile) ||
    !['all', 'auto', 'none'].includes(closingMarkers)
  ) {
    throw new StringifyError('Invalid profile or closingMarkers option.');
  }

  if (
    !Array.isArray(includes) ||
    includes.some(
      (value) =>
        !['meta', 'type', 'reference', 'attributes', 'closing'].includes(value),
    )
  ) {
    throw new StringifyError(
      'Invalid includes option. Expected annotation categories.',
    );
  }

  return {
    adapters,
    profile,
    closingMarkers,
    includes,
    definitions: new Set(),
  };
}
