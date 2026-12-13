import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { normalize } from '#tree';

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

describe('named block adjacent bodies', () => {
  it('should keep an adjacent heading as the body of a named block', () => {
    expect(normalize(parse(':: item #i\n## Hi').json())).toEqual({
      type: 'root',
      children: [
        {
          type: 'item',
          kind: 'custom',
          form: 'block',
          ref: 'i',
          children: [
            {
              type: 'heading',
              depth: 2,
              children: [{ type: 'text', value: 'Hi' }],
            },
          ],
        },
      ],
    });
  });

  it('should keep an adjacent paragraph line as the body of a named block', () => {
    expect(
      normalize(parse(':: notion:callout #c\nSome *text*\n;; #c').json()),
    ).toMatchObject({
      children: [
        {
          type: 'callout',
          kind: 'notion',
          ref: 'c',
          children: [
            {
              type: 'paragraph',
              children: [
                { type: 'text', value: 'Some ' },
                {
                  type: 'emphasis',
                  children: [{ type: 'text', value: 'text' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });
});
