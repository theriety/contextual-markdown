import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify, StringifyError } from '#stringify';

import { normalize } from '#tree';

import type { MdcxRoot, MdcxPhrasingContent } from '#types/ast';

describe('canonical semantic round trips', () => {
  it('should preserve plain Markdown in the commonmark profile', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'heading',
          depth: 2,
          children: [{ type: 'text', value: 'Native' }],
        },
        {
          type: 'paragraph',
          children: [
            { type: 'strong', children: [{ type: 'inlineCode', value: 'x' }] },
          ],
        },
      ],
    };
    const source = stringify(ast, { profile: 'commonmark' });
    expect(normalize(parse(source, { profile: 'commonmark' }).json())).toEqual(
      normalize(ast),
    );
    expect(
      stringify(parse(source, { profile: 'commonmark' }), {
        profile: 'commonmark',
      }),
    ).toBe(source);
  });

  it('should reject semantic metadata in the commonmark profile', () => {
    expect(() =>
      stringify(
        { type: 'root', ref: 'doc', children: [] },
        { profile: 'commonmark' },
      ),
    ).toThrow(StringifyError);
  });

  it('should round-trip independently generated phrasing with reproducible seeds', () => {
    for (const seed of [1, 42, 652, 0x5e_ed]) {
      const ast = createGeneratedDocument(seed);
      const source = stringify(ast, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });
      expect(
        normalize(parse(source).json()),
        `seed=${seed}\nAST=${JSON.stringify(ast)}\nsource=${source}`,
      ).toEqual(normalize(ast));
      expect(
        stringify(parse(source), {
          includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        }),
        `seed=${seed}`,
      ).toBe(source);
    }
  });
});

function createGeneratedDocument(seed: number): MdcxRoot {
  let state = seed;
  const alphabet = ['*', '[', ']', '\\', '&', '😀', 'a', '_', '`', ':', '#'];
  const children: MdcxPhrasingContent[] = Array.from(
    { length: 24 },
    (_, index) => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
      const value = `x${alphabet[state % alphabet.length]}y`;

      return index % 3 === 0
        ? { type: 'strong', children: [{ type: 'text', value }] }
        : { type: 'text', value };
    },
  );

  return { type: 'root', children: [{ type: 'paragraph', children }] };
}
