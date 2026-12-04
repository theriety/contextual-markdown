import { describe, expect, it } from 'vitest';

import {
  isMarkdownFlowShape,
  isMarkdownPhrasingShape,
  isMarkdownShape,
  isNode,
  validateTree,
} from '#tree';

import type { MdcxNode } from '#types';

describe('public Markdown flow shape guard', () => {
  it.each<MdcxNode<string>>([
    { type: 'heading', depth: 2, children: [] },
    { type: 'heading', kind: 'common', depth: 2, children: [] },
    { type: 'heading', kind: 'notion', form: 'block', depth: 2, children: [] },
  ])('should accept complete headings across namespaces: $kind', (node) => {
    expect(isMarkdownFlowShape(node)).toBe(true);
  });

  it.each<MdcxNode<string>>([
    { type: 'html', kind: 'html', form: 'inline', value: '<b>' },
    { type: 'listItem', children: [] },
    { type: 'tableRow', children: [] },
    { type: 'tableCell', children: [] },
    { type: 'callout', kind: 'custom', form: 'block', children: [] },
    { type: 'heading', kind: 'custom', form: 'block', children: [] },
  ])(
    'should reject nodes without a complete permitted flow shape: $type',
    (node) => {
      expect(isMarkdownFlowShape(node)).toBe(false);
    },
  );
});

describe('public Markdown phrasing shape guard', () => {
  it.each<MdcxNode<string>>([
    { type: 'strong', children: [{ type: 'text', value: 'bold' }] },
    { type: 'strong', kind: 'notion', form: 'inline', children: [] },
    { type: 'text', value: 'plain' },
    { type: 'text', kind: 'notion', form: 'inline', value: 'classified' },
    { type: 'image', url: 'image.svg', alt: '' },
    {
      type: 'image',
      kind: 'notion',
      form: 'inline',
      url: 'image.svg',
      alt: '',
    },
    { type: 'html', kind: 'html', form: 'inline', value: '<b>' },
  ])(
    'should accept complete native and application phrasing: $type',
    (node) => {
      expect(isMarkdownPhrasingShape(node)).toBe(true);
    },
  );

  it.each<MdcxNode<string>>([
    { type: 'html', kind: 'html', form: 'block', value: '<style>' },
    { type: 'heading', depth: 2, children: [] },
    { type: 'listItem', children: [] },
    { type: 'tableRow', children: [] },
    { type: 'tableCell', children: [] },
    { type: 'image', kind: 'custom', form: 'inline', children: [] },
    { type: 'mention', kind: 'custom', form: 'inline', children: [] },
    { type: 'html', kind: 'notion', form: 'document', children: [] },
  ])('should reject nonphrasing or incomplete named shapes: $type', (node) => {
    expect(isMarkdownPhrasingShape(node)).toBe(false);
  });
});

describe('fn:isMarkdownShape', () => {
  it('should distinguish named heading constructs from complete classified headings', () => {
    const named: MdcxNode<'notion'> = {
      type: 'heading',
      kind: 'notion',
      form: 'block',
      children: [],
    };
    const classified: MdcxNode<'notion'> = {
      type: 'heading',
      kind: 'notion',
      form: 'block',
      depth: 2,
      children: [],
    };
    expect([
      isNode(named),
      isMarkdownShape(named),
      isNode(classified),
      isMarkdownShape(classified),
    ]).toEqual([true, false, true, true]);
    expect(isNode({ type: 'futureApp' })).toBe(false);
  });

  it('should distinguish generic application bodies from native phrasing bodies', () => {
    const generic: MdcxNode<'notion'> = {
      type: 'paragraph',
      kind: 'notion',
      form: 'block',
      children: [{ type: 'paragraph', children: [] }],
    };
    expect([isNode(generic), isMarkdownShape(generic)]).toEqual([true, false]);
    expect(
      isMarkdownShape({
        type: 'page',
        kind: 'notion',
        form: 'document',
        children: [],
      }),
    ).toBe(false);
    expect(
      isMarkdownShape({
        type: 'future',
        kind: 'custom',
        form: 'inline',
        children: [],
      }),
    ).toBe(false);

    for (const node of [
      { type: 'root', children: [] },
      { type: 'listItem', children: [] },
      { type: 'tableRow', children: [] },
      { type: 'tableCell', children: [] },
      { type: 'text', value: 'literal' },
    ] satisfies MdcxNode[]) {
      expect(isMarkdownShape(node)).toBe(true);
    }
  });
});

describe('fn:validateTree', () => {
  it('should reject blocks in phrasing and documents among descendants', () => {
    for (const child of [
      { type: 'paragraph', children: [] },
      { type: 'page', kind: 'notion', form: 'document', children: [] },
    ]) {
      expect(() =>
        validateTree({
          type: 'root',
          children: [{ type: 'paragraph', children: [child] }],
        }),
      ).toThrow();
    }
  });

  it('should reject arbitrary application children in restricted collections', () => {
    const application = {
      type: 'widget',
      kind: 'notion',
      form: 'block',
      children: [],
    };

    for (const node of [
      { type: 'list', children: [application] },
      { type: 'table', children: [application] },
      {
        type: 'table',
        children: [{ type: 'tableRow', children: [application] }],
      },
    ]) {
      expect(() => validateTree({ type: 'root', children: [node] })).toThrow();
    }
  });

  it('should preserve definitions in blockquotes and list items', () => {
    const definition = {
      type: 'definition',
      identifier: 'build',
      url: '/build',
    };
    expect(() =>
      validateTree({
        type: 'root',
        children: [
          { type: 'blockquote', children: [definition] },
          {
            type: 'list',
            children: [{ type: 'listItem', children: [definition] }],
          },
        ],
      }),
    ).not.toThrow();
  });

  it('should reject links hidden below formatting and application wrappers', () => {
    expect(() =>
      validateTree({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'link',
                url: '/outer',
                children: [
                  {
                    type: 'strong',
                    children: [
                      {
                        type: 'badge',
                        kind: 'custom',
                        form: 'inline',
                        children: [
                          { type: 'link', url: '/inner', children: [] },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toThrow();
  });

  it('should accept an image inside a link without flattening its alternative', () => {
    expect(() =>
      validateTree({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'link',
                url: '/build',
                children: [
                  { type: 'image', url: 'badge.svg', alt: 'Build status' },
                ],
              },
            ],
          },
        ],
      }),
    ).not.toThrow();
  });
});
