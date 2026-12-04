import { describe, expect, it } from 'vitest';

import { stringify, StringifyError } from '#stringify';

import { assertRoundTrip } from './assert';

describe('canonical literals', () => {
  it('should select a tilde fence when a language token contains backticks', () => {
    assertRoundTrip({
      type: 'root',
      children: [{ type: 'code', lang: 'a`b', value: '~~~\ntext' }],
    });
  });

  it('should reject inline math without an approved source grammar', () => {
    expect(() =>
      stringify({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [{ type: 'inlineMath', value: 'z=1' }],
          },
        ],
      }),
    ).toThrow(StringifyError);
  });

  it.each(['<div>\nhello\n</div>', '<!-- note -->'])(
    'should preserve opaque block HTML %s',
    (value) => {
      assertRoundTrip({ type: 'root', children: [{ type: 'html', value }] });
    },
  );

  it('should preserve inline HTML surrounding literal text', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'html', value: '<span>' },
            { type: 'text', value: 'body' },
            { type: 'html', value: '</span>' },
          ],
        },
      ],
    });
  });

  it('should reject HTML literals that cannot be parsed as HTML', () => {
    expect(() =>
      stringify({ type: 'root', children: [{ type: 'html', value: 'hello' }] }),
    ).toThrow();
  });

  it('should preserve hard breaks and adjacent recursive formatting boundaries', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'emphasis', children: [{ type: 'text', value: 'one' }] },
            { type: 'emphasis', children: [{ type: 'text', value: 'two' }] },
            { type: 'break' },
            {
              type: 'strong',
              children: [
                {
                  type: 'emphasis',
                  children: [{ type: 'text', value: 'three' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it.each([
    String.raw`*literal* _text_ [label](url) :custom[x] \ end`,
    '# heading\n---\n1. list\n> quote\n:: custom:note',
    'A & B <tag> ![image](x) `code` ~~deleted~~',
    'Unicode 😀 é 中文\ttext',
  ])('should preserve syntax-looking literal text: %s', (value) => {
    assertRoundTrip({
      type: 'root',
      children: [{ type: 'paragraph', children: [{ type: 'text', value }] }],
    });
  });

  it.each(['a`b', '`edge`', ' ', '  ', 'a``b`c'])(
    'should select collision-safe inline code for %j',
    (value) => {
      assertRoundTrip({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              { type: 'strong', children: [{ type: 'inlineCode', value }] },
            ],
          },
        ],
      });
    },
  );

  it.each(['', ' ', 'line\n```\nline', '~~~\n````\nend\n'])(
    'should preserve opaque fenced code %j',
    (value) => {
      assertRoundTrip({
        type: 'root',
        children: [{ type: 'code', value, lang: 'ts', meta: 'title="demo"' }],
      });
    },
  );

  it.each(['', 'a\nb', 'a\rb'])(
    'should reject unrepresentable inline-code value %j',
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
});
