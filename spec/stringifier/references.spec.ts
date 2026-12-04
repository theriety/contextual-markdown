import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import type { MdcxPhrasingContent, MdcxRoot } from '#types/ast';

describe('image reference semantic preservation', () => {
  it('should preserve an image shortcut whose alternative comes from an autolink label', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'imageReference',
              identifier: '<a@b.com>',
              referenceType: 'shortcut',
              alt: 'a@b.com',
            },
          ],
        },
        { type: 'definition', identifier: '<a@b.com>', url: '/target' },
      ],
    };
    const source = stringify(ast);
    expect(normalize(parse(source).json())).toEqual(normalize(ast));
  });

  it('should reject an autolink association whose label would activate a nested resource', () => {
    expect(() =>
      stringify({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'linkReference',
                identifier: '<a@b.com>',
                referenceType: 'shortcut',
                children: [{ type: 'text', value: '<a@b.com>' }],
              },
            ],
          },
          { type: 'definition', identifier: '<a@b.com>', url: '/target' },
        ],
      }),
    ).toThrow();
  });

  it.each(['full', 'shortcut'] as const)(
    'should handle an omitted image alternative according to its %s association',
    (referenceType) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              { type: 'imageReference', identifier: '<i>', referenceType },
            ],
          },
          { type: 'definition', identifier: '<i>', url: '/target' },
        ],
      };

      if (referenceType === 'shortcut') {
        expect(() => stringify(ast)).toThrow();

        return;
      }

      const source = stringify(ast);
      expect(normalize(parse(source).json())).toEqual(normalize(ast));
    },
  );

  it.each<MdcxPhrasingContent[]>([
    [{ type: 'break' }],
    [{ type: 'image', url: '/badge', alt: 'badge' }],
  ])(
    'should reject a shortcut whose literal association cannot preserve its children %#',
    (...children) => {
      expect(() =>
        stringify({
          type: 'root',
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'linkReference',
                  identifier: 'label',
                  referenceType: 'shortcut',
                  children,
                },
              ],
            },
            { type: 'definition', identifier: 'label', url: '/target' },
          ],
        }),
      ).toThrow();
    },
  );

  it('should preserve mixed text and formatting in a shortcut association', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'linkReference',
              identifier: 'a*b*c',
              referenceType: 'shortcut',
              children: [
                { type: 'text', value: '' },
                { type: 'text', value: 'a' },
                { type: 'emphasis', children: [{ type: 'text', value: 'b' }] },
                { type: 'text', value: 'c' },
              ],
            },
          ],
        },
        { type: 'definition', identifier: 'a*b*c', url: '/target' },
      ],
    };
    const source = stringify(ast);
    expect(normalize(parse(source).json())).toEqual(normalize(ast));
  });

  it.each<MdcxPhrasingContent[]>([
    [{ type: 'strong', children: [{ type: 'text', value: 'foo' }] }],
    [
      {
        type: 'emphasis',
        children: [{ type: 'text', value: 'foo', ref: 'inside' }],
      },
    ],
    [
      {
        type: 'emphasis',
        ref: 'outer',
        children: [{ type: 'text', value: 'foo' }],
      },
    ],
  ])(
    'should reject a shortcut association that would change its rich content %#',
    (...children) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'linkReference',
                identifier: '*foo*',
                label: '*foo*',
                referenceType: 'shortcut',
                children,
              },
            ],
          },
          {
            type: 'definition',
            identifier: '*foo*',
            label: '*foo*',
            url: '/foo',
          },
        ],
      };

      expect(() => stringify(ast)).toThrow();
    },
  );

  it('should preserve a rich link reference whose association uses underscore formatting', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'linkReference',
              identifier: '__foo__',
              label: '__foo__',
              referenceType: 'shortcut',
              children: [
                { type: 'strong', children: [{ type: 'text', value: 'foo' }] },
              ],
            },
          ],
        },
        {
          type: 'definition',
          identifier: '__foo__',
          label: '__foo__',
          url: '/foo',
        },
      ],
    };

    const source = stringify(ast);
    const reparsed = parse(source).json();

    expect(normalize(reparsed)).toEqual(normalize(ast));
    expect(stringify(reparsed)).toBe(source);
  });

  it.each([
    { identifier: '*badge*', label: '*badge*', alt: 'badge' },
    { identifier: '`badge`', label: '`badge`', alt: 'badge' },
    { identifier: '**badge**', label: '**badge**', alt: 'badge' },
  ])('should preserve rich shortcut association $identifier', (association) => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'imageReference',
              referenceType: 'shortcut',
              ...association,
            },
          ],
        },
        {
          type: 'definition',
          identifier: association.identifier,
          label: association.label,
          url: '/badge.svg',
        },
      ],
    };

    const source = stringify(ast);
    const reparsed = parse(source).json();

    expect(normalize(reparsed)).toEqual(normalize(ast));
    expect(stringify(reparsed)).toBe(source);
  });

  it.each(['shortcut', 'collapsed'] as const)(
    'should reject an external %s image whose alternative text disagrees with its association',
    (referenceType) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'imageReference',
                identifier: '*badge*',
                label: '*badge*',
                alt: 'different',
                referenceType,
              },
            ],
          },
          {
            type: 'definition',
            identifier: '*badge*',
            label: '*badge*',
            url: '/badge.svg',
          },
        ],
      };

      expect(() => stringify(ast)).toThrow();
    },
  );
});
