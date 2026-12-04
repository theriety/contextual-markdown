import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

describe('block control boundaries', () => {
  it('should annotate a complete HTML literal in a one-line envelope', () => {
    expect(parse(':: html:html <style> ;;').json()).toMatchObject({
      children: [
        { type: 'html', kind: 'html', form: 'block', value: '<style>' },
      ],
    });
  });

  it('should retain a named html construct when its body is ordinary Markdown', () => {
    expect(parse(':: notion:html text ;;').json()).toMatchObject({
      children: [
        {
          type: 'html',
          kind: 'notion',
          form: 'block',
          children: [
            { type: 'paragraph', children: [{ type: 'text', value: 'text' }] },
          ],
        },
      ],
    });
  });

  it.each(['$$', '$$unclosed', '::note.invalid', '::', ':::note'])(
    'should leave an unrecognized opener literal: %s',
    (source) => {
      expect(parse(source).json()).toMatchObject({
        children: [
          { type: 'paragraph', children: [{ type: 'text', value: source }] },
        ],
      });
    },
  );

  it.each([
    [':: note {unfinished', 'MDCX_ANNOTATION_INVALID'],
    [':: common:\n  first\n\n  second', 'MDCX_AST_INVALID'],
  ])(
    'should reject an incomplete committed block envelope: %s',
    (source, code) => {
      expect(() => parse(source)).toThrow(expect.objectContaining({ code }));
    },
  );

  it.each([
    { source: ':: #row | body | neighbor |', row: { ref: 'row' }, cell: {} },
    { source: '| :: #cell body | neighbor |', row: {}, cell: { ref: 'cell' } },
  ])(
    'should bound an unclosed table annotation to its row or cell: $source',
    ({ source, row, cell }) => {
      const tree = parse(
        `| H | Other |\n| --- | --- |\n${source}\n| following | row |`,
      ).json();

      expect(tree).toMatchObject({
        children: [
          {
            type: 'table',
            children: [
              { type: 'tableRow' },
              {
                type: 'tableRow',
                ...row,
                children: [
                  {
                    type: 'tableCell',
                    ...cell,
                    children: [{ type: 'text', value: 'body' }],
                  },
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'neighbor' }],
                  },
                ],
              },
              {
                type: 'tableRow',
                children: [
                  { children: [{ value: 'following' }] },
                  { children: [{ value: 'row' }] },
                ],
              },
            ],
          },
        ],
      });
    },
  );

  it('should keep mismatched backtick runs opaque to table separators [R18]', () => {
    expect(parse('| H |\n| --- |\n| ``a`|b`` |').json()).toMatchObject({
      children: [
        {
          type: 'table',
          children: [
            { type: 'tableRow' },
            {
              children: [{ children: [{ type: 'inlineCode', value: 'a`|b' }] }],
            },
          ],
        },
      ],
    });
  });

  it('should keep terminator text inside a resource title within its one-line annotation', () => {
    expect(
      parse(':: #link [label](/resource "literal ` ;; text") ;;').json(),
    ).toMatchObject({
      children: [
        {
          type: 'paragraph',
          ref: 'link',
          children: [
            {
              type: 'link',
              url: '/resource',
              title: 'literal ` ;; text',
              children: [{ value: 'label' }],
            },
          ],
        },
      ],
    });
  });

  it('should keep terminator-like text inside unequal code runs in one-line annotations', () => {
    expect(parse(':: common: ``a` ;; b`` ;;').json()).toMatchObject({
      children: [
        {
          type: 'paragraph',
          children: [{ type: 'inlineCode', value: 'a` ;; b' }],
        },
      ],
    });
  });

  it.each([';; #row', ';;'])(
    'should consume an aligned closer after an own-line row annotation: %s',
    (closer) => {
      expect(
        parse(
          `| H | Other |\n| --- | --- |\n:: #row\n| body | neighbor |\n${closer}\n| following | row |`,
        ).json(),
      ).toMatchObject({
        children: [
          {
            type: 'table',
            children: [
              { type: 'tableRow' },
              {
                type: 'tableRow',
                ref: 'row',
                children: [
                  { children: [{ value: 'body' }] },
                  { children: [{ value: 'neighbor' }] },
                ],
              },
              {
                type: 'tableRow',
                children: [
                  { children: [{ value: 'following' }] },
                  { children: [{ value: 'row' }] },
                ],
              },
            ],
          },
        ],
      });
    },
  );

  it('should reject a mismatched closer after an own-line row annotation', () => {
    expect(() =>
      parse(
        '| H | Other |\n| --- | --- |\n:: #row\n| body | neighbor |\n;; #other',
      ),
    ).toThrow(
      expect.objectContaining({ code: 'MDCX_CLOSING_MARKER_MISMATCH' }),
    );
  });

  it('should stack an own-line row annotation over an inline row annotation', () => {
    expect(
      parse(
        '| H | Other |\n| --- | --- |\n:: {tone: info}\n:: #row | body | neighbor |',
      ).json(),
    ).toMatchObject({
      children: [
        {
          type: 'table',
          children: [
            { type: 'tableRow' },
            {
              type: 'tableRow',
              ref: 'row',
              attributes: { tone: 'info' },
              children: [
                { children: [{ value: 'body' }] },
                { children: [{ value: 'neighbor' }] },
              ],
            },
          ],
        },
      ],
    });
  });
});
