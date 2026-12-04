import { expect } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import type { MdcxRoot } from '#types';

/**
 * verifies semantic round-trip fidelity, canonical output and input immutability
 * @param ast source tree to serialize and reparse
 */
export function assertRoundTrip(ast: MdcxRoot<string>): void {
  const before = structuredClone(ast);
  const source = stringify(ast, {
    includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
  });
  expect(normalize(parse(source).json()), source).toEqual(normalize(ast));
  expect(
    stringify(parse(source), {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    }),
  ).toBe(source);
  expect(ast).toEqual(before);
}
