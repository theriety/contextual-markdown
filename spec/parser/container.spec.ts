import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

describe('Markdown and MDCX container boundaries', () => {
  it('should annotate an indented item target without inventing a nested list', () => {
    expect(
      parse(':: common:item {audit: true}#item\n  - body\n;; #item').json(),
    ).toMatchObject({
      children: [
        {
          type: 'list',
          children: [
            {
              type: 'listItem',
              ref: 'item',
              attributes: { audit: true },
              children: [{ type: 'paragraph', children: [{ value: 'body' }] }],
            },
          ],
        },
      ],
    });
  });

  it('should end a list before a following named block', () => {
    expect(parse('- item\n:: note\n  body').json()).toMatchObject({
      children: [
        { type: 'list', children: [{ type: 'listItem' }] },
        {
          type: 'note',
          kind: 'custom',
          children: [{ type: 'paragraph', children: [{ value: 'body' }] }],
        },
      ],
    });
  });

  it('should reject an anonymous annotation with no following target after a list', () => {
    expect(() => parse('- item\n:: {}#next')).toThrow(
      expect.objectContaining({ code: 'MDCX_AST_INVALID' }),
    );
  });

  it('should keep a blank separator outside the named body', () => {
    expect(parse(':: note\n  first\n\nplain').json()).toMatchObject({
      children: [
        {
          type: 'note',
          children: [{ type: 'paragraph', children: [{ value: 'first' }] }],
        },
        { type: 'paragraph', children: [{ value: 'plain' }] },
      ],
    });
  });

  it('should build a named one-line construct around its complete paragraph', () => {
    expect(parse(':: custom:note text ;;').json()).toMatchObject({
      children: [
        {
          type: 'note',
          kind: 'custom',
          form: 'block',
          children: [{ type: 'paragraph', children: [{ value: 'text' }] }],
        },
      ],
    });
  });

  describe('container sentinel', () => {
    it("should replace a sentinel-owned block's own reference with the annotation reference", () => {
      expect(
        parse(':: #box\n  ---\n  :: note #inner\n    body\n;; #box').json(),
      ).toMatchObject({
        children: [
          {
            type: 'note',
            kind: 'custom',
            ref: 'box',
            children: [{ type: 'paragraph', children: [{ value: 'body' }] }],
          },
        ],
      });
    });

    it('should keep the inner reference when the sentinel annotation has none', () => {
      expect(
        parse(':: {audit: true}\n  ---\n  :: note #inner\n    body').json(),
      ).toMatchObject({
        children: [
          {
            type: 'note',
            ref: 'inner',
            attributes: { audit: true },
          },
        ],
      });
    });

    it('should group sentinel-separated named blocks under one container', () => {
      expect(
        parse(
          ':: #group\n  ---\n  :: note\n    first\n  ---\n  :: note\n    second',
        ).json(),
      ).toMatchObject({
        children: [
          {
            type: 'container',
            kind: 'custom',
            form: 'block',
            ref: 'group',
            children: [
              {
                type: 'note',
                children: [{ children: [{ value: 'first' }] }],
              },
              { type: 'thematicBreak' },
              {
                type: 'note',
                children: [{ children: [{ value: 'second' }] }],
              },
            ],
          },
        ],
      });
    });

    it('should reject separated native targets that hold no named block', () => {
      expect(() => parse(':: #group\n  one\n\n  ---\n\n  two')).toThrow(
        expect.objectContaining({ code: 'MDCX_AST_INVALID' }),
      );
    });
  });
});
