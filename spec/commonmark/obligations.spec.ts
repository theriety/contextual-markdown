import { describe, expect, it } from 'vitest';

import { parse, stringify } from '#index';
import { normalize } from '#tree';

import type { MdcxRoot } from '#types';

describe('public semantic preservation obligations', () => {
  it.each([
    ':: note#a\n  Body\n ;; #a',
    ':: note#a\n  Body\n;; {other: true}',
    ':: note#a\n  Body\n;; #"a"',
  ])(
    'should reject misaligned or malformed closing controls %j [R08]',
    (source) => {
      expect(() => parse(source)).toThrow();
    },
  );

  it.each(['', 'a\nb'])(
    'should reject an inline code value with no approved lossless encoding %j [AUD-S03]',
    (value) => {
      expect(() =>
        stringify({
          type: 'root',
          children: [
            { type: 'paragraph', children: [{ type: 'inlineCode', value }] },
          ],
        }),
      ).toThrow();
    },
  );

  it('should distinguish an empty named sibling from an unattached anonymous annotation [R07]', () => {
    expect(() => parse(':: common:#empty\n\nText')).toThrow();
    const tree = parse(':: custom:paragraph#empty\n\nText').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          kind: 'custom',
          form: 'block',
          ref: 'empty',
          children: [],
        },
        { type: 'paragraph', children: [{ type: 'text', value: 'Text' }] },
      ],
    });
    expect(
      normalize(
        parse(
          stringify(tree, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(normalize(tree));
  });

  it('should preserve exact divider framing and reject committed incomplete front matter [R10]', () => {
    expect(() => parse('---')).toThrow(
      expect.objectContaining({ code: 'MDCX_ANNOTATION_INVALID' }),
    );
    expect(normalize(parse('---oops\nbody').json())).toEqual({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [{ type: 'text', value: '---oops\nbody' }],
        },
      ],
    });
    expect(() => parse('---\nauthor: A\n')).toThrow();
    const tree: MdcxRoot = {
      type: 'root',
      children: [{ type: 'thematicBreak' }],
    };
    expect(
      normalize(
        parse(
          stringify(tree, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(tree);
    expect(normalize(parse('---\nauthor: A\n---').json())).toEqual({
      type: 'root',
      attributes: { author: 'A' },
      children: [],
    });
    expect(
      parse('---\nauthor: A\n', { profile: 'commonmark' }).json().children.at(0)
        ?.type,
    ).toBe('thematicBreak');
  });

  it('should require a table separator immediately after its header [R19]', () => {
    const source = '| A |\n| data |\n| --- |';

    expect(normalize(parse(source).json())).toEqual({
      type: 'root',
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: source }] },
      ],
    });
    expect(normalize(parse('| A |\n| --- |\n| --- |').json())).toEqual({
      type: 'root',
      children: [
        {
          type: 'table',
          align: [null],
          children: [
            {
              type: 'tableRow',
              children: [
                { type: 'tableCell', children: [{ type: 'text', value: 'A' }] },
              ],
            },
            {
              type: 'tableRow',
              children: [
                {
                  type: 'tableCell',
                  children: [{ type: 'text', value: '---' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should preserve named classification independently from code and table body dispatch [R22]', () => {
    const tree = parse(
      ':: custom:callout\n  ```ts\n  x\n  ```\n\n:: custom:table\n  | x | y |\n\n:: custom:layout\n  | A |\n  | --- |\n  | x |',
    ).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'callout',
          kind: 'custom',
          form: 'block',
          children: [{ type: 'code', lang: 'ts', value: 'x' }],
        },
        {
          type: 'table',
          kind: 'custom',
          form: 'block',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', value: '| x | y |' }],
            },
          ],
        },
        {
          type: 'layout',
          kind: 'custom',
          form: 'block',
          children: [
            {
              type: 'table',
              align: [null],
              children: [
                {
                  type: 'tableRow',
                  children: [
                    {
                      type: 'tableCell',
                      children: [{ type: 'text', value: 'A' }],
                    },
                  ],
                },
                {
                  type: 'tableRow',
                  children: [
                    {
                      type: 'tableCell',
                      children: [{ type: 'text', value: 'x' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    const canonical = stringify(tree, {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });
    expect(normalize(parse(canonical).json())).toEqual(normalize(tree));
    expect(
      stringify(parse(canonical), {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      }),
    ).toBe(canonical);
  });

  it.each(['\n', '\r\n', '\r'])(
    'should retain original paragraph and text endpoints with %j [C01]',
    (newline) => {
      const source = `a${newline}b${newline}`;
      const ast = parse(source, { profile: 'commonmark' }).json();

      expect(ast.children).toEqual([
        {
          type: 'paragraph',
          range: {
            start: { line: 1, column: 1, offset: 0 },
            end: { line: 2, column: 2, offset: source.length - newline.length },
          },
          children: [
            {
              type: 'text',
              value: 'a\nb',
              range: {
                start: { line: 1, column: 1, offset: 0 },
                end: {
                  line: 2,
                  column: 2,
                  offset: source.length - newline.length,
                },
              },
            },
          ],
        },
      ]);
    },
  );

  it('should replace NUL without shifting Unicode source coordinates [C02]', () => {
    const source = 'a\0b 😀漢字';
    const ast = parse(source, { profile: 'commonmark' }).json();

    expect(ast.children).toEqual([
      {
        type: 'paragraph',
        range: {
          start: { line: 1, column: 1, offset: 0 },
          end: { line: 1, column: 9, offset: 8 },
        },
        children: [
          {
            type: 'text',
            value: 'a�b 😀漢字',
            range: {
              start: { line: 1, column: 1, offset: 0 },
              end: { line: 1, column: 9, offset: 8 },
            },
          },
        ],
      },
    ]);
  });
});
