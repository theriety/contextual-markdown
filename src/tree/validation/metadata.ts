import { validateAnnotationValue } from '#parser/annotation/runtime';
import { ParseError } from '#parser/errors';

import { validateNodeKind } from '../resolution';

import { checkRange } from './range';

import { fail, isRecord } from './record';

import type { NodeRecord } from './record';

/**
 * validates semantic metadata independently of node classification
 * @param value node record
 * @param identities document identity set
 * @returns resolved namespace
 */
export function checkMetadata(
  value: NodeRecord,
  identities: Set<string>,
): string {
  if (value.kind !== undefined) {
    validateNodeKind(value.kind);
  }

  const kind = value.kind ?? 'common';
  validateNodeKind(kind);

  if (kind === 'common') {
    if (value.form !== undefined) {
      fail('Native nodes must not carry form.');
    }
  } else if (
    value.form !== 'document' &&
    value.form !== 'block' &&
    value.form !== 'inline'
  ) {
    fail('Application nodes require form.');
  }

  if (value.ref !== undefined) {
    checkIdentity(value.ref, kind, identities);
  }

  if (value.attributes !== undefined) {
    checkAttributes(value.attributes);
  }

  if (value.data !== undefined && !isRecord(value.data)) {
    fail('Processing data must be an object.');
  }

  if (value.range !== undefined) {
    checkRange(value.range);
  }

  return kind;
}

/**
 * validates and indexes one namespace-scoped reference
 * @param ref external reference
 * @param kind namespace
 * @param identities document identity set
 */
function checkIdentity(
  ref: unknown,
  kind: string,
  identities: Set<string>,
): void {
  if (typeof ref !== 'string' || !/^\w[\w-]*$/.test(ref)) {
    fail('Reference must be a valid identity suffix.');
  }

  const identity = JSON.stringify([kind, ref]);

  if (identities.has(identity)) {
    throw new ParseError(
      'MDCX_DUPLICATE_IDENTITY',
      `Duplicate identity ${identity}.`,
    );
  }

  identities.add(identity);
}

/**
 * validates the attribute trust boundary and reserved selectors
 * @param value semantic mapping
 */
function checkAttributes(value: unknown): void {
  if (!isRecord(value)) {
    fail('Attributes must be a mapping.');
  }

  validateAnnotationValue({ value, context: {}, seen: new WeakSet() });

  for (const key of ['type', 'kind', 'form', 'ref']) {
    if (Object.hasOwn(value, key)) {
      fail(`Structural field ${key} cannot occur in attributes.`);
    }
  }
}
