import { isNodeKind, validateAdapters } from '#tree';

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
        ![
          'profile',
          'closingMarkers',
          'includes',
          'adapters',
          'defaultNodeKind',
          'omit',
        ].includes(key),
    )
  ) {
    throw new StringifyError(
      'Unknown stringifier option. Use profile, closingMarkers, includes, adapters, defaultNodeKind, and omit only.',
    );
  }

  validateAdapters(options.adapters);

  const {
    adapters,
    profile = 'mdcx',
    closingMarkers = 'auto',
    includes = ['meta', 'reference', 'attributes', 'closing'],
    defaultNodeKind,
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

  validateDefaultNodeKind(defaultNodeKind);

  return {
    adapters,
    profile,
    closingMarkers,
    includes,
    ...(defaultNodeKind !== undefined && { defaultNodeKind }),
    definitions: new Set(),
  };
}

/**
 * checks that the default kind names a namespace
 * @param defaultNodeKind the kind a reader assigns unannotated nodes
 * @throws {StringifyError} when it is not a namespace identifier
 */
function validateDefaultNodeKind(defaultNodeKind: unknown): void {
  if (defaultNodeKind !== undefined && !isNodeKind(defaultNodeKind)) {
    throw new StringifyError(
      'Invalid defaultNodeKind option. Expected a namespace identifier.',
    );
  }
}
