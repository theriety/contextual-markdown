import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { normalize } from '#tree';

describe('fn:parse', () => {
  describe('named MDCX constructs', () => {
    it.each([
      ':: common:',
      ':: common: {} ;;',
      ':: common:heading {} Paragraph ;;',
      ':: note{value: [1, 2}',
      ':: note#a\n;; #bad.ref',
      ':: note#a\n;; #b',
    ])('should reject committed malformed block controls: %s', (source) => {
      expect(() => parse(source)).toThrow();
    });

    it('should keep an unindented opener after an empty named block as its sibling', () => {
      expect(normalize(parse(':: custom:a\n:: custom:b').json())).toEqual({
        type: 'root',
        children: [
          { type: 'a', kind: 'custom', form: 'block', children: [] },
          { type: 'b', kind: 'custom', form: 'block', children: [] },
        ],
      });
    });

    it('should leave a third colon outside the block opener grammar', () => {
      expect(parse(':::note').json()).toMatchObject({
        children: [{ type: 'paragraph', children: [{ value: ':::note' }] }],
      });
    });

    it('should report an actionable location for a mismatched closing assertion', () => {
      expect(() => parse(':: note#a\n  Body\n;; #b')).toThrow(
        expect.objectContaining({
          code: expect.any(String),
          position: expect.objectContaining({ line: 3, column: 1 }),
        }),
      );
    });

    it('should parse recursive inline content and typed attributes', () => {
      expect(
        parse(
          ':metric[**Revenue**]{value: 42, verified: true, unit: null}#revenue',
        ).json(),
      ).toMatchObject({
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'metric',
                kind: 'custom',
                form: 'inline',
                ref: 'revenue',
                attributes: { value: 42, verified: true, unit: null },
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
      });
    });

    it.each([
      '::notion:callout{tone: info}#a',
      ':: notion:callout {tone: info}#a',
      '::\t notion:callout\t {tone: info} \t#a\t ',
    ])(
      'should accept horizontal spacing between block components: %s',
      (header) => {
        expect(parse(`${header}\n  Remember.\n;; #a`).json()).toMatchObject({
          children: [
            {
              type: 'callout',
              kind: 'notion',
              form: 'block',
              ref: 'a',
              attributes: { tone: 'info' },
              children: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'Remember.' }],
                },
              ],
            },
          ],
        });
      },
    );

    it.each([':: note\n  Body.', ':: note\n  Body.\n;;'])(
      'should permit EOF or explicit close: %s',
      (source) => {
        expect(parse(source).json()).toMatchObject({
          children: [
            {
              type: 'note',
              kind: 'custom',
              form: 'block',
              children: [{ type: 'paragraph' }],
            },
          ],
        });
      },
    );

    it('should close owned content on dedent without consuming its sibling', () => {
      expect(parse(':: note\n  Inside.\nOutside.').json()).toMatchObject({
        children: [
          {
            type: 'note',
            children: [{ type: 'paragraph', children: [{ value: 'Inside.' }] }],
          },
          { type: 'paragraph', children: [{ value: 'Outside.' }] },
        ],
      });
    });

    it('should consume exactly two spaces and preserve remaining code indentation', () => {
      expect(parse(':: note\n      literal\n;;').json()).toMatchObject({
        children: [
          { type: 'note', children: [{ type: 'code', value: 'literal' }] },
        ],
      });
    });

    it.each([
      ';; #orphan',
      ':: note#a\n  Body\n;; #b',
      ':: note\n  Body\n;; #a',
      ':: parent#p\n  :: child#c\n    Body\n  ;; #p',
    ])('should reject invalid local closing assertions: %s', (source) => {
      expect(() => parse(source)).toThrow();
    });

    it('should keep empty application blocks unambiguous', () => {
      expect(
        parse(':: futureApp:future#empty\n;; #empty').json(),
      ).toMatchObject({
        children: [
          {
            type: 'future',
            kind: 'futureApp',
            form: 'block',
            ref: 'empty',
            children: [],
          },
        ],
      });
    });

    it('should stop inline references before sentence punctuation', () => {
      expect(parse('See :person[Alice]#alice.').json()).toMatchObject({
        children: [
          {
            children: [
              { type: 'text', value: 'See ' },
              { type: 'person', ref: 'alice' },
              { type: 'text', value: '.' },
            ],
          },
        ],
      });
    });

    it('should leave separated reference text unattached', () => {
      expect(parse(':person[Alice] #alice').json()).toMatchObject({
        children: [
          {
            children: [
              { type: 'person', children: [{ value: 'Alice' }] },
              { type: 'text', value: ' #alice' },
            ],
          },
        ],
      });
    });

    it('should reject duplicate identities across inline and block nodes in one namespace', () => {
      expect(() =>
        parse(':: custom:note#same\n  :custom:person[Alice]#same'),
      ).toThrow();
    });

    it('should permit the same reference in different namespaces', () => {
      expect(
        parse(':: notion:note#same\n  :github:person[Alice]#same').json(),
      ).toMatchObject({
        children: [
          {
            ref: 'same',
            kind: 'notion',
            children: [{ children: [{ ref: 'same', kind: 'github' }] }],
          },
        ],
      });
    });

    it('should preserve Markdown container surrounding MDCX', () => {
      expect(
        parse('> :: note\n>   - One\n>   - Two\n> ;;').json(),
      ).toMatchObject({
        children: [
          {
            type: 'blockquote',
            children: [
              {
                type: 'note',
                children: [
                  {
                    type: 'list',
                    children: [{ type: 'listItem' }, { type: 'listItem' }],
                  },
                ],
              },
            ],
          },
        ],
      });
    });

    it('should leave legacy annotation text without semantic metadata', () => {
      expect(normalize(parse('[text]{{ key: value }}').json())).toEqual({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [{ type: 'text', value: '[text]{{ key: value }}' }],
          },
        ],
      });
    });

    it('should disable MDCX syntax in the commonmark profile', () => {
      expect(
        parse(':person[Alice]#a', { profile: 'commonmark' }).json(),
      ).toMatchObject({
        children: [
          {
            type: 'paragraph',
            children: [{ type: 'text', value: ':person[Alice]#a' }],
          },
        ],
      });
    });
  });
});
