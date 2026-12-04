import { describe, it } from 'vitest';

import { assertRoundTrip } from './assert';

describe('canonical resources', () => {
  it('should preserve spaces tabs and angle brackets in resource destinations', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'link',
              url: 'a b\tc<d>e',
              title: 'line\nbreak',
              children: [{ type: 'text', value: 'Resource' }],
            },
          ],
        },
      ],
    });
  });

  it('should preserve a native link with an empty destination and explicit empty title', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'link',
              url: '',
              title: '',
              children: [{ type: 'text', value: 'Empty target' }],
            },
          ],
        },
      ],
    });
  });

  it('should preserve images and definitions with omitted optional labels', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'image', url: 'image.svg' },
            {
              type: 'linkReference',
              identifier: 'id',
              referenceType: 'full',
              children: [{ type: 'text', value: 'Label' }],
            },
          ],
        },
        { type: 'definition', identifier: 'id', url: 'https://example.com' },
      ],
    });
  });

  it.each(['full', 'collapsed', 'shortcut'] as const)(
    'should preserve %s reference associations and definitions',
    (referenceType) => {
      assertRoundTrip({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'linkReference',
                identifier: 'build',
                label: 'Build',
                referenceType,
                children: [{ type: 'text', value: 'Build' }],
              },
              { type: 'text', value: ' ' },
              {
                type: 'imageReference',
                identifier: 'build',
                label: 'Build',
                referenceType,
                alt: 'Build',
              },
            ],
          },
          {
            type: 'definition',
            identifier: 'build',
            label: 'Build',
            url: 'https://example.com/build',
            title: 'Build status',
          },
        ],
      });
    },
  );

  it('should preserve a linked image and recursively formatted label with difficult resources', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'link',
              url: 'https://example.com/a(b)?x=1&y=2',
              title: String.raw`a "quote" and \ slash`,
              children: [
                {
                  type: 'image',
                  url: 'badge.svg',
                  alt: 'Build [status]',
                  title: 'Badge',
                },
                {
                  type: 'strong',
                  children: [{ type: 'text', value: ' Ready!' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });
});
