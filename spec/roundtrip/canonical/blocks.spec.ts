import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify, StringifyError } from '#stringify';

import { assertRoundTrip } from './assert';

describe('canonical blocks', () => {
  it('should preserve empty quotes and list items', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        { type: 'blockquote', children: [] },
        {
          type: 'list',
          ordered: false,
          children: [{ type: 'listItem', children: [] }],
        },
      ],
    });
  });

  it('should preserve separate paragraphs inside a tight list item', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'list',
          ordered: false,
          spread: false,
          children: [
            {
              type: 'listItem',
              spread: false,
              children: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'First' }],
                },
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'Second' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should reject independently loose single-item lists without erasing spread', () => {
    expect(() =>
      stringify({
        type: 'root',
        children: [
          {
            type: 'list',
            ordered: false,
            spread: true,
            children: [
              {
                type: 'listItem',
                spread: false,
                children: [
                  {
                    type: 'paragraph',
                    children: [{ type: 'text', value: 'Single' }],
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toThrow(StringifyError);
  });

  it('should preserve ordinary thematic breaks and literal math', () => {
    assertRoundTrip({
      type: 'root',
      children: [{ type: 'thematicBreak' }, { type: 'math', value: 'x+y' }],
    });
  });

  it.each([
    ['default output', undefined],
    ['plain Markdown', []],
  ] as const)(
    'should keep adjacent ordered lists separate in %s',
    (_, includes) => {
      const item = (value: string) => ({
        type: 'listItem' as const,
        children: [
          {
            type: 'paragraph' as const,
            children: [{ type: 'text' as const, value }],
          },
        ],
      });
      const source = stringify(
        {
          type: 'root',
          children: [
            { type: 'list', ordered: true, children: [item('First')] },
            { type: 'list', ordered: true, children: [item('Second')] },
          ],
        },
        includes && { includes: [...includes] },
      );

      expect(source).toBe('1. First\n\n1) Second');
      expect(parse(source).json().children).toHaveLength(2);
    },
  );

  it('should preserve adjacent lists, multi-block items and quoted block boundaries', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'list',
          ordered: true,
          start: 3,
          spread: true,
          children: [
            {
              type: 'listItem',
              spread: true,
              checked: false,
              children: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'First' }],
                },
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'Second' }],
                },
              ],
            },
          ],
        },
        {
          type: 'list',
          ordered: true,
          start: 7,
          spread: false,
          children: [
            {
              type: 'listItem',
              spread: false,
              children: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'Separate list' }],
                },
              ],
            },
          ],
        },
        {
          type: 'blockquote',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', value: 'Quote one' }],
            },
            {
              type: 'paragraph',
              children: [{ type: 'text', value: 'Quote two' }],
            },
          ],
        },
      ],
    });
  });
});
