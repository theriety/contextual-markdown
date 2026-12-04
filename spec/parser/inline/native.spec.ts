import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

describe('fn:parse', () => {
  describe('recursive inline syntax', () => {
    it.each([
      [String.raw`a\!`, 'a!'],
      ['a&amp;', 'a&'],
    ])(
      'should preserve raw identifiers and decoded labels: %s',
      (raw, label) => {
        expect(parse(`[${raw}]\n\n[${raw}]: /url`).json()).toMatchObject({
          children: [
            {
              children: [
                {
                  type: 'linkReference',
                  identifier: raw,
                  label,
                  referenceType: 'shortcut',
                },
              ],
            },
            { type: 'definition', identifier: raw, label },
          ],
        });
      },
    );

    it.each([
      ':note[missing',
      ':note[X]{value: [}',
      ':note[X]#',
      ':note[X]{kind: common}',
    ])('should reject committed malformed inline controls: %s', (source) => {
      expect(() => parse(source)).toThrow();
    });

    it('should reject conflicting nested native-envelope attributes', () => {
      expect(() => parse(':[:[x]{a: 1}]{b: 2}')).toThrow();
    });

    it('should preserve inner metadata through an empty outer envelope', () => {
      expect(parse(':[:[x]{a: 1}]{}').json()).toMatchObject({
        children: [
          { children: [{ type: 'text', value: 'x', attributes: { a: 1 } }] },
        ],
      });
    });

    it('should permit meaningful outer metadata over an empty inner envelope', () => {
      expect(parse(':[:[x]{}]{b: 2}').json()).toMatchObject({
        children: [
          { children: [{ type: 'text', value: 'x', attributes: { b: 2 } }] },
        ],
      });
    });

    it('should preserve unsupported single-dollar math as literal text', () => {
      expect(parse('$z=1$').json()).toMatchObject({
        children: [{ children: [{ type: 'text', value: '$z=1$' }] }],
      });
    });

    it.each([':', 'time: value'])(
      'should consume an ordinary colon without resetting the cursor: %s',
      (source) => {
        expect(parse(source).json()).toMatchObject({
          children: [{ children: [{ type: 'text', value: source }] }],
        });
      },
    );

    it.each(['\u{A0}', 'text\u{A0}'])(
      'should preserve non-ASCII whitespace as literal text: %j',
      (source) => {
        expect(parse(source).json()).toMatchObject({
          children: [{ children: [{ type: 'text', value: source }] }],
        });
      },
    );

    it('should retain entity-produced whitespace before a source newline', () => {
      expect(parse('a&#32;\nb').json()).toMatchObject({
        children: [{ children: [{ type: 'text', value: 'a \nb' }] }],
      });
    });

    it('should preserve empty named inline application constructs resembling native blocks [R03]', () => {
      expect(parse(':custom:paragraph[]#empty').json()).toMatchObject({
        children: [
          {
            children: [
              {
                type: 'paragraph',
                kind: 'custom',
                form: 'inline',
                ref: 'empty',
                children: [],
              },
            ],
          },
        ],
      });
    });

    it('should permit a code opener after an escaped backtick', () => {
      expect(parse('\\``foo`').json()).toMatchObject({
        children: [
          {
            children: [
              { type: 'text', value: '`' },
              { type: 'inlineCode', value: 'foo' },
            ],
          },
        ],
      });
    });

    it('should preserve opaque inline code inside strong emphasis [AUD-I02, AUD-S04]', () => {
      expect(parse('**`x`**').json()).toMatchObject({
        children: [
          {
            children: [
              {
                type: 'strong',
                children: [{ type: 'inlineCode', value: 'x' }],
              },
            ],
          },
        ],
      });
    });

    it('should treat double underscores as strong emphasis [AUD-I06]', () => {
      expect(parse('__text__').json()).toMatchObject({
        children: [
          {
            children: [
              { type: 'strong', children: [{ type: 'text', value: 'text' }] },
            ],
          },
        ],
      });
    });

    it('should resolve nested delimiter runs recursively [AUD-I01]', () => {
      expect(parse('***both***').json()).toMatchObject({
        children: [
          {
            children: [
              {
                type: 'emphasis',
                children: [{ type: 'strong', children: [{ value: 'both' }] }],
              },
            ],
          },
        ],
      });
    });

    it.each([
      ['`` a`b ``', 'a`b'],
      ['`  `', '  '],
      ['` a\nb `', 'a b'],
      ['`` ` ``', '`'],
    ])(
      'should match code runs and normalize code whitespace: %s [AUD-I03]',
      (source, value) => {
        expect(parse(source).json()).toMatchObject({
          children: [{ children: [{ type: 'inlineCode', value }] }],
        });
      },
    );

    it('should preserve image nodes inside links [AUD-I04]', () => {
      expect(
        parse('[![Build status](badge.svg)](https://example.com/build)').json(),
      ).toMatchObject({
        children: [
          {
            children: [
              {
                type: 'link',
                url: 'https://example.com/build',
                children: [
                  { type: 'image', url: 'badge.svg', alt: 'Build status' },
                ],
              },
            ],
          },
        ],
      });
    });

    it('should preserve balanced destinations and titles [AUD-I04]', () => {
      expect(parse('[label](path(a) "A title")').json()).toMatchObject({
        children: [
          {
            children: [
              {
                type: 'link',
                url: 'path(a)',
                title: 'A title',
                children: [{ value: 'label' }],
              },
            ],
          },
        ],
      });
    });

    it('should prevent an outer link from containing an inner link', () => {
      expect(parse('[foo [bar](/url)](/outer)').json()).toMatchObject({
        children: [
          {
            children: [
              { type: 'text', value: '[foo ' },
              { type: 'link', url: '/url', children: [{ value: 'bar' }] },
              { type: 'text', value: '](/outer)' },
            ],
          },
        ],
      });
    });

    it('should match custom brackets without interpreting opaque code as a closer', () => {
      expect(parse(':note[Read `]` and [link](/url)]').json()).toMatchObject({
        children: [
          {
            children: [
              {
                type: 'note',
                children: [
                  { value: 'Read ' },
                  { type: 'inlineCode', value: ']' },
                  { value: ' and ' },
                  { type: 'link', url: '/url' },
                ],
              },
            ],
          },
        ],
      });
    });

    it('should decode escapes and entities only in active text [AUD-I05]', () => {
      expect(parse('\\* &amp; `&amp; \\*`').json()).toMatchObject({
        children: [
          {
            children: [
              { type: 'text', value: '* & ' },
              { type: 'inlineCode', value: String.raw`&amp; \*` },
            ],
          },
        ],
      });
    });

    it('should resolve definitions declared after use and preserve associations', () => {
      expect(
        parse('[label][ID]\n\n[ID]: /target "Title"').json(),
      ).toMatchObject({
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'linkReference',
                identifier: 'id',
                label: 'ID',
                referenceType: 'full',
                children: [{ value: 'label' }],
              },
            ],
          },
          {
            type: 'definition',
            identifier: 'id',
            url: '/target',
            title: 'Title',
          },
        ],
      });
    });

    it('should leave a failed full reference literal instead of substituting a shortcut', () => {
      expect(parse('[foo][missing]\n\n[foo]: /target').json()).toMatchObject({
        children: [
          { children: [{ type: 'text', value: '[foo][missing]' }] },
          { type: 'definition' },
        ],
      });
    });

    it.each([
      '['.repeat(20_000),
      '!['.repeat(10_000),
      '['.repeat(20_000) + ']',
    ])('should preserve long unmatched bracket input [AUD-P01]', (source) => {
      expect(parse(source).json()).toMatchObject({
        children: [{ children: [{ type: 'text', value: source }] }],
      });
    });
    it('should annotate one native inline target directly', () => {
      expect(
        parse(':notion:[**Ready**]{ok: true}#status').json(),
      ).toMatchObject({
        children: [
          {
            children: [
              {
                type: 'strong',
                kind: 'notion',
                form: 'inline',
                ref: 'status',
                attributes: { ok: true },
                children: [{ value: 'Ready' }],
              },
            ],
          },
        ],
      });
    });
  });
});
