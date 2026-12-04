import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { normalize } from '#tree';

describe('reference definition boundaries', () => {
  it('should distinguish invalid same-line titles from following prose [SEC-P2-002]', () => {
    const inline = normalize(
      parse('[a]: /x "unterminated\n[b]: /y', { profile: 'commonmark' }).json(),
    );
    const following = normalize(
      parse('[a]: /x\n"unterminated\n[b]: /y', {
        profile: 'commonmark',
      }).json(),
    );

    expect(inline).toEqual({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [{ type: 'text', value: '[a]: /x "unterminated\n[b]: /y' }],
        },
      ],
    });
    expect(following).toEqual({
      type: 'root',
      children: [
        { type: 'definition', identifier: 'a', url: '/x' },
        {
          type: 'paragraph',
          children: [{ type: 'text', value: '"unterminated\n[b]: /y' }],
        },
      ],
    });
  });

  it('should preserve escaped multiline labels titles and original quote coordinates [SEC-P2-002]', () => {
    const source = '> [a\\!\r\n> b]:\r\n> /x "one\\"\r\n> two"';
    const tree = parse(source, { profile: 'commonmark' }).json();

    expect(tree).toMatchObject({
      children: [
        {
          type: 'blockquote',
          children: [
            {
              type: 'definition',
              identifier: String.raw`a\! b`,
              label: 'a!\nb',
              url: '/x',
              title: 'one"\ntwo',
              range: {
                start: { offset: 2 },
                end: { offset: source.length },
              },
            },
          ],
        },
      ],
    });
  });

  it('should preserve complete parenthesized titles and reject nested delimiters or missing resources [SEC-P2-002]', () => {
    expect(
      normalize(parse('[a]: /x (title)', { profile: 'commonmark' }).json()),
    ).toEqual({
      type: 'root',
      children: [
        { type: 'definition', identifier: 'a', url: '/x', title: 'title' },
      ],
    });

    for (const source of [
      '[a]: /x (nested (title))',
      '[a]: /x "unterminated',
      '[a]:',
    ]) {
      expect(
        normalize(parse(source, { profile: 'commonmark' }).json()),
      ).toEqual({
        type: 'root',
        children: [
          { type: 'paragraph', children: [{ type: 'text', value: source }] },
        ],
      });
    }
  });
});
