import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import examples from './spec.json';

describe('official CommonMark source canonical cycles', () => {
  for (const { example, markdown, section } of examples) {
    it(`CYCLE-${example} [${section}]`, () => {
      const original = parse(markdown, { profile: 'commonmark' }).json();

      const canonical = stringify(original, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });
      const reparsed = parse(canonical).json();

      expect(normalize(reparsed), canonical).toEqual(normalize(original));
      expect(
        stringify(reparsed, {
          includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        }),
      ).toBe(canonical);
    });
  }
});

describe('official native CommonMark writer cycles', () => {
  for (const { example, markdown, section } of examples) {
    it(`should preserve CM-WRITER-${example} [${section}]`, () => {
      const original = parse(markdown, { profile: 'commonmark' }).json();
      const canonical = stringify(original, { profile: 'commonmark' });
      const reparsed = parse(canonical, { profile: 'commonmark' }).json();

      expect(normalize(reparsed), canonical).toEqual(normalize(original));
      expect(stringify(reparsed, { profile: 'commonmark' })).toBe(canonical);
    });
  }
});
