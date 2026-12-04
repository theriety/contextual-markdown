import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import type { MdcxRoot } from '#types/ast';

describe('writer formatting', () => {
  it('should preserve adjacent emphasis in CommonMark on the first canonical write [CORR-P1-202]', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'emphasis', children: [{ type: 'text', value: 'a' }] },
            { type: 'emphasis', children: [{ type: 'text', value: 'b' }] },
          ],
        },
      ],
    };
    const output = stringify(ast, { profile: 'commonmark' });
    const reparsed = parse(output, { profile: 'commonmark' }).json();

    expect(normalize(reparsed)).toEqual(normalize(ast));
    expect(stringify(reparsed, { profile: 'commonmark' })).toBe(output);
  });

  it.each(['commonmark', 'mdcx'] as const)(
    'should preserve maximum ordered starts and multiple items in %s [CORR-P2-201]',
    (profile) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'list',
            ordered: true,
            start: 999_999_999,
            spread: false,
            children: ['a', 'b'].map((value) => ({
              type: 'listItem',
              spread: false,
              children: [
                { type: 'paragraph', children: [{ type: 'text', value }] },
              ],
            })),
          },
        ],
      };
      const output = stringify(ast, { profile });
      const reparsed = parse(output, { profile }).json();

      expect(normalize(reparsed)).toEqual(normalize(ast));
      expect(stringify(reparsed, { profile })).toBe(output);
    },
  );

  it.each([
    '*a*_b_',
    '**a**__b__',
    '*a*__b__',
    '**a**_b_',
    '**_a_**',
    '*__a__*',
    'a*b*c',
    '`x`*a*_b_`y`',
  ])(
    'should preserve CommonMark recursive formatting source cycles %j [CORR-P1-202]',
    (source) => {
      const ast = parse(source, { profile: 'commonmark' }).json();
      const output = stringify(ast, { profile: 'commonmark' });
      const reparsed = parse(output, { profile: 'commonmark' }).json();

      expect(normalize(reparsed)).toEqual(normalize(ast));
      expect(stringify(reparsed, { profile: 'commonmark' })).toBe(output);
    },
  );

  it('should preserve three adjacent formatting runs and Unicode intraword boundaries [CORR-P1-202]', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'text', value: 'é' },
            { type: 'emphasis', children: [{ type: 'text', value: 'a' }] },
            { type: 'emphasis', children: [{ type: 'text', value: 'b' }] },
            { type: 'emphasis', children: [{ type: 'text', value: 'c' }] },
            { type: 'text', value: '漢' },
          ],
        },
      ],
    };
    const output = stringify(ast, { profile: 'commonmark' });
    const reparsed = parse(output, { profile: 'commonmark' }).json();

    expect(normalize(reparsed)).toEqual(normalize(ast));
    expect(stringify(reparsed, { profile: 'commonmark' })).toBe(output);
  });

  it('should write nested formatting before intraword text with one flat marker', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'emphasis',
              children: [
                { type: 'strong', children: [{ type: 'text', value: 'bold' }] },
              ],
            },
            { type: 'text', value: 'ly' },
          ],
        },
      ],
    };
    const output = stringify(ast);

    expect(output).toBe('***bold***ly');
    expect(normalize(parse(output).json())).toEqual(normalize(ast));
  });
});
