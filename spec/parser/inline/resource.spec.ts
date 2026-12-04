import { describe, expect, it } from 'vitest';

import { parse, parseInlineContent } from '#parse';

describe('inline resource and whitespace boundaries', () => {
  it.each(['type: 12', 'type: "bad type"', 'ref: "bad ref"'])(
    'should reject an invalid document selector before building its root: %s',
    (selector) => {
      expect(() => parse('---\n' + selector + '\n---')).toThrow(
        expect.objectContaining({ code: 'MDCX_AST_INVALID' }),
      );
    },
  );

  it('should preserve a definition ending in horizontal whitespace', () => {
    expect(parse('[a]: /url  ').json()).toMatchObject({
      children: [{ type: 'definition', identifier: 'a', url: '/url' }],
    });
  });

  it.each(['- x', '- x\n\n'])(
    'should retain a final list item when marker lookahead reaches EOF: %s',
    (source) => {
      expect(parse(source).json()).toMatchObject({
        children: [
          {
            type: 'list',
            children: [
              {
                type: 'listItem',
                children: [
                  {
                    type: 'paragraph',
                    children: [{ type: 'text', value: 'x' }],
                  },
                ],
              },
            ],
          },
        ],
      });
    },
  );

  it.each([
    { label: 'mismatched collection', value: '{broken]' },
    {
      label: 'UTF-8 byte overflow',
      value: '{value: "' + '😀'.repeat(4096) + '"}',
    },
  ])(
    'should preserve an ordinary table cell after an unsuccessful mapping probe: $label',
    ({ value }) => {
      expect(parse('a | b\n- | -\n' + value + ' | tail').json()).toMatchObject({
        children: [
          {
            type: 'table',
            children: [
              { type: 'tableRow' },
              {
                type: 'tableRow',
                children: [
                  { type: 'tableCell', children: [{ type: 'text', value }] },
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'tail' }],
                  },
                ],
              },
            ],
          },
        ],
      });
    },
  );

  it('should recognize emphasis after an astral Unicode symbol', () => {
    expect(parseInlineContent('😀_x_')).toMatchObject([
      { type: 'text', value: '😀' },
      { type: 'emphasis', children: [{ type: 'text', value: 'x' }] },
    ]);
  });

  it.each(['![a\\\nb](x)', '![a  \nb](x)'])(
    'should preserve an image-label hard break in its textual alternative: %s',
    (source) => {
      expect(parseInlineContent(source)).toMatchObject([
        { type: 'image', url: 'x', alt: 'a\nb' },
      ]);
    },
  );

  it('should retain an empty nested image alternative without inventing text', () => {
    expect(parseInlineContent('![before![](inner)after](outer)')).toMatchObject(
      [{ type: 'image', url: 'outer', alt: 'beforeafter' }],
    );
  });

  it('should preserve an unfinished parenthesized destination as text', () => {
    const source = '[label](unfinished(';

    expect(parseInlineContent(source)).toMatchObject([
      { type: 'text', value: source },
    ]);
  });

  it('should reject a transformation returning an invalid literal value', () => {
    expect(() =>
      parse('body', {
        // deliberately exercises validation of an external runtime callback
        // @ts-expect-error invalid runtime node must be diagnosed
        onNode: () => ({ type: 'text', value: 1 }),
      }),
    ).toThrow(expect.objectContaining({ code: 'MDCX_AST_INVALID' }));
  });

  it('should keep multiple autolinks outside a deactivated enclosing link', () => {
    expect(parseInlineContent('[<aa:b> <aa:c>](/url)')).toMatchObject([
      { type: 'text', value: '[' },
      { type: 'link', url: 'aa:b' },
      { type: 'text', value: ' ' },
      { type: 'link', url: 'aa:c' },
      { type: 'text', value: '](/url)' },
    ]);
  });

  it.each(['[label][unfinished', '[label][' + 'x'.repeat(1000) + ']'])(
    'should preserve an incomplete or overlong reference label: %s',
    (source) => {
      expect(parseInlineContent(source)).toMatchObject([
        { type: 'text', value: source },
      ]);
    },
  );

  it('should fall back to text when a destination exceeds shared grammar depth', () => {
    const source = '[label](' + '('.repeat(129) + 'x' + ')'.repeat(130);

    expect(parseInlineContent(source)).toMatchObject([
      { type: 'text', value: source },
    ]);
  });

  it.each([
    '[label](/url (nested(title)))',
    '[label](/url "first\n\nsecond")',
    '[label](/url "unterminated)',
  ])('should preserve a malformed title as text: %s', (source) => {
    expect(parseInlineContent(source)).toMatchObject([
      { type: 'text', value: source },
    ]);
  });

  it.each(['a\\\n \tb', 'a  \n \tb'])(
    'should consume continuation indentation after a hard break: %s',
    (source) => {
      expect(parseInlineContent(source)).toMatchObject([
        { type: 'text', value: 'a' },
        { type: 'break' },
        { type: 'text', value: 'b' },
      ]);
    },
  );

  it('should preserve a long tilde run as text in phrasing content', () => {
    expect(parseInlineContent('a ~~~b~~~ c')).toMatchObject([
      { type: 'text', value: 'a ~~~b~~~ c' },
    ]);
  });

  it('should reject a hook that inserts block content into an existing paragraph', () => {
    expect(() =>
      parse('body', {
        onNode: (node) =>
          node.type === 'text'
            ? { type: 'paragraph', children: [] }
            : undefined,
      }),
    ).toThrow(expect.objectContaining({ code: 'MDCX_AST_INVALID' }));
  });
});
