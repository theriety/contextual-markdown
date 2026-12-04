import { describe, expect, it } from 'vitest';

import { normalize } from '#tree';

import type { MdcxRoot } from '#types';

describe('fn:normalize', () => {
  it('should equate empty image alternatives and decoded default association labels only', () => {
    const explicit: MdcxRoot = {
      type: 'root',
      children: [
        { type: 'definition', identifier: 'a&amp;b', label: 'a&b', url: '/' },
        {
          type: 'paragraph',
          children: [
            { type: 'image', url: '/image', alt: '' },
            {
              type: 'imageReference',
              identifier: 'a&amp;b',
              label: 'a&b',
              referenceType: 'full',
              alt: '',
            },
            {
              type: 'linkReference',
              identifier: 'a&amp;b',
              label: 'a&b',
              referenceType: 'full',
              children: [],
            },
          ],
        },
      ],
    };
    expect(normalize(explicit)).toEqual({
      type: 'root',
      children: [
        { type: 'definition', identifier: 'a&amp;b', url: '/' },
        {
          type: 'paragraph',
          children: [
            { type: 'image', url: '/image' },
            {
              type: 'imageReference',
              identifier: 'a&amp;b',
              referenceType: 'full',
            },
            {
              type: 'linkReference',
              identifier: 'a&amp;b',
              referenceType: 'full',
              children: [],
            },
          ],
        },
      ],
    });
    const distinct: MdcxRoot = {
      type: 'root',
      children: [
        { type: 'definition', identifier: 'a&amp;b', label: 'A&B', url: '/' },
        {
          type: 'paragraph',
          children: [{ type: 'image', url: '/image', alt: 'Meaningful' }],
        },
      ],
    };
    expect(normalize(distinct)).toEqual(distinct);
  });
});
