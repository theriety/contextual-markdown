import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import type { MdcxRoot } from '#types/ast';

describe('fn:stringify', () => {
  it('should emit namespace-first selectors, canonical spacing and closing assertions', () => {
    const ast: MdcxRoot<string> = {
      type: 'root',
      children: [
        {
          type: 'callout',
          kind: 'notion',
          form: 'block',
          ref: 'notice',
          attributes: { tone: 'info' },
          children: [],
        },
      ],
    };
    expect(
      stringify(ast, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        closingMarkers: 'all',
      }),
    ).toMatch(/:: notion:callout \{ ?tone: info ?\} #notice\n;; #notice/u);
  });

  it.each(['all', 'auto', 'none'] as const)(
    'should preserve an annotated heading under %s closing policy',
    (closingMarkers) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'heading',
            depth: 2,
            ref: 'heading',
            children: [{ type: 'text', value: 'Title' }],
          },
        ],
      };
      const source = stringify(ast, {
        closingMarkers,
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });
      expect(source).toContain('#heading');
      expect(normalize(parse(source).json())).toEqual(normalize(ast));
    },
  );

  it('should preserve adjacent literal text boundary spaces on the first write', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'text', value: 'hello ' },
            { type: 'text', value: 'world' },
          ],
        },
      ],
    };
    const source = stringify(ast);
    expect(normalize(parse(source).json())).toEqual(normalize(ast));
    expect(stringify(parse(source))).toBe(source);
  });

  it('should preserve inline annotations with typed values and explicit generic identity', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'metric',
              kind: 'custom',
              form: 'inline',
              ref: 'revenue',
              attributes: {
                value: 42,
                verified: true,
                unit: null,
                title: '0012',
              },
              children: [
                {
                  type: 'strong',
                  children: [{ type: 'text', value: 'Revenue' }],
                },
              ],
            },
          ],
        },
      ],
    };
    const source = stringify(ast, {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });
    expect(source).toContain(':custom:metric[');
    expect(source).toContain('#revenue');
    expect(
      normalize(parse(source, { defaultNodeKind: 'notion' }).json()),
    ).toEqual(normalize(ast));
  });

  it('should write native row and cell types when types are included', () => {
    const source =
      '| A | B |\n| --- | --- |\n:: common: #row | :: common: #cell x | y |';

    expect(
      stringify(parse(source), {
        includes: ['meta', 'reference', 'attributes', 'closing', 'type'],
      }),
    ).toContain(
      ':: common:row #row\n| :: common:cell #cell x | :: common:cell y |',
    );
  });
});
