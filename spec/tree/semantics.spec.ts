import { describe, expect, it } from 'vitest';

import { getIdentity, getTextContent, normalize, walk } from '#tree';

import type { MdcxRoot } from '#types';

describe('fn:normalize', () => {
  it('should equate mdast defaults while preserving nested mapping and array values', () => {
    const explicit: MdcxRoot = {
      type: 'root',
      attributes: { nested: { z: [false, 'false', null], a: 1 } },
      children: [
        {
          type: 'list',
          ordered: true,
          start: 1,
          spread: false,
          children: [
            { type: 'listItem', spread: null, checked: null, children: [] },
          ],
        },
      ],
    };
    const omitted: MdcxRoot = {
      type: 'root',
      attributes: { nested: { a: 1, z: [false, 'false', null] } },
      children: [
        {
          type: 'list',
          ordered: true,
          children: [{ type: 'listItem', children: [] }],
        },
      ],
    };
    expect(normalize(explicit)).toEqual(normalize(omitted));
    expect(normalize(explicit)).toEqual({
      type: 'root',
      attributes: { nested: { a: 1, z: [false, 'false', null] } },
      children: [
        {
          type: 'list',
          ordered: true,
          children: [{ type: 'listItem', children: [] }],
        },
      ],
    });
  });

  it('should remove processing metadata while preserving identically named attributes', () => {
    const tree: MdcxRoot = {
      type: 'root',
      kind: 'common',
      data: { cache: true },
      range: {
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 1, column: 1, offset: 0 },
      },
      attributes: { position: 'semantic', data: { z: -0, a: null } },
      children: [
        {
          type: 'paragraph',
          attributes: {},
          children: [
            { type: 'text', value: '' },
            { type: 'text', value: 'a' },
            { type: 'text', kind: 'common', value: 'b' },
            { type: 'text', ref: 'kept', value: '' },
          ],
        },
      ],
    };
    const before = structuredClone(tree);
    expect(normalize(tree)).toEqual({
      type: 'root',
      attributes: { data: { a: null, z: 0 }, position: 'semantic' },
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'text', value: 'ab' },
            { type: 'text', ref: 'kept', value: '' },
          ],
        },
      ],
    });
    expect(tree).toEqual(before);
  });

  it('should preserve task state, list starts, titles and reference associations', () => {
    const tree: MdcxRoot = {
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
              checked: false,
              spread: true,
              children: [
                {
                  type: 'paragraph',
                  children: [
                    {
                      type: 'imageReference',
                      identifier: 'badge',
                      label: 'Badge',
                      referenceType: 'collapsed',
                      alt: 'Build',
                    },
                    {
                      type: 'link',
                      url: '/build',
                      title: 'Status',
                      children: [],
                    },
                  ],
                },
              ],
            },
            { type: 'listItem', checked: null, children: [] },
          ],
        },
      ],
    };
    expect(normalize(tree)).toEqual({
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
              checked: false,
              spread: true,
              children: [
                {
                  type: 'paragraph',
                  children: [
                    {
                      type: 'imageReference',
                      identifier: 'badge',
                      label: 'Badge',
                      referenceType: 'collapsed',
                      alt: 'Build',
                    },
                    {
                      type: 'link',
                      url: '/build',
                      title: 'Status',
                      children: [],
                    },
                  ],
                },
              ],
            },
            { type: 'listItem', children: [] },
          ],
        },
      ],
    });
  });
});

describe('fn:walk', () => {
  it('should visit only structural children in preorder with snapshot paths', () => {
    const tree: MdcxRoot = {
      type: 'root',
      attributes: { children: [{ type: 'text', value: 'hidden' }] },
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: 'visible' }] },
      ],
    };
    const visits: unknown[] = [];
    walk(tree, ({ node, parent, path }) => {
      visits.push([node.type, parent?.type, path]);
    });
    expect(visits).toEqual([
      ['root', undefined, []],
      ['paragraph', 'root', ['children', 0]],
      ['text', 'paragraph', ['children', 0, 'children', 0]],
    ]);
    expect(getTextContent(tree)).toBe('visible');
  });

  it('should extract opaque literals and textual image alternatives in child order', () => {
    expect(
      getTextContent({
        type: 'paragraph',
        children: [
          { type: 'inlineCode', value: '**opaque**' },
          { type: 'image', url: '/badge', alt: 'badge' },
          { type: 'inlineMath', value: 'x+y' },
          { type: 'image', url: '/empty' },
        ],
      }),
    ).toBe('**opaque**badgex+y');
  });
});

describe('fn:getIdentity', () => {
  it('should retain identity across construct and form edits without inventing missing refs', () => {
    expect(
      getIdentity({
        type: 'callout',
        kind: 'notion',
        form: 'block',
        ref: 'a',
        children: [],
      }),
    ).toEqual(
      getIdentity({
        type: 'mention',
        kind: 'notion',
        form: 'inline',
        ref: 'a',
        children: [],
      }),
    );
    expect(getIdentity({ type: 'paragraph', ref: 'a', children: [] })).toEqual([
      'common',
      'a',
    ]);
    expect(getIdentity({ type: 'paragraph', children: [] })).toBeUndefined();
  });
});
