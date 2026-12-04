import { describe, expect, it } from 'vitest';

import {
  isMarkdownShape,
  isNativeNode,
  isNode,
  getTextContent,
  validateTree,
} from '#tree';

describe('fn:validateTree', () => {
  it('should reject GFM hard breaks through formatting and application wrappers', () => {
    for (const content of [
      { type: 'break' },
      { type: 'strong', children: [{ type: 'break' }] },
      {
        type: 'badge',
        kind: 'custom',
        form: 'inline',
        children: [{ type: 'break' }],
      },
    ]) {
      expect(() =>
        validateTree({
          type: 'root',
          children: [
            {
              type: 'table',
              children: [
                {
                  type: 'tableRow',
                  children: [{ type: 'tableCell', children: [content] }],
                },
              ],
            },
          ],
        }),
      ).toThrow();
    }
  });

  it('should require a language when code metadata needs an information string', () => {
    for (const code of [
      { type: 'code', value: 'x', meta: 'extra' },
      { type: 'code', value: 'x', lang: '', meta: 'extra' },
    ]) {
      expect(() => validateTree({ type: 'root', children: [code] })).toThrow();
    }

    for (const code of [
      { type: 'code', value: 'x' },
      { type: 'code', value: 'x', meta: null },
      { type: 'code', value: 'x', lang: 'ts', meta: 'extra' },
    ]) {
      expect(() =>
        validateTree({ type: 'root', children: [code] }),
      ).not.toThrow();
    }
  });

  it('should require complete generic envelopes and valid construct identifiers', () => {
    for (const node of [
      { type: '', children: [] },
      { type: 1, children: [] },
      { type: 'bad:name', kind: 'custom', form: 'block', children: [] },
      { type: 'widget', kind: 'custom', form: 'block' },
      { type: 'widget', kind: 'custom', form: 'block', children: {} },
      { type: 'paragraph', kind: 'custom', form: 'block', children: [null] },
      {
        type: 'paragraph',
        kind: 'custom',
        form: 'block',
        children: [{ type: 'unknown' }],
      },
      {
        type: 'paragraph',
        kind: 'custom',
        form: 'block',
        children: [],
        extra: true,
      },
    ]) {
      expect(() => validateTree({ type: 'root', children: [node] })).toThrow();
    }
  });

  it('should reject missing source points without reconstructing coordinates', () => {
    expect(() =>
      validateTree({
        type: 'root',
        children: [],
        range: { start: null, end: { line: 1, column: 1 } },
      }),
    ).toThrow();
  });

  it('should preserve form-sensitive named constructs and complete application phrasing', () => {
    const paragraph = {
      type: 'paragraph',
      kind: 'custom',
      form: 'inline',
      children: [{ type: 'text', value: 'named' }],
    } as const;
    const candidate: unknown = {
      type: 'root',
      children: [{ type: 'paragraph', children: [paragraph] }],
    };
    validateTree(candidate);
    const parent = candidate.children.at(0);

    if (!parent || !('children' in parent)) {
      throw new Error('Expected paragraph');
    }

    const node = parent.children.at(0);

    if (!node) {
      throw new Error('Expected custom inline');
    }

    expect([isMarkdownShape(node), isNativeNode(node)]).toEqual([false, false]);
    expect(getTextContent(candidate)).toBe('named');
    expect(
      isNode({
        type: 'paragraph',
        kind: 'notion',
        form: 'block',
        children: [
          { type: 'status', kind: 'notion', form: 'inline', children: [] },
        ],
      }),
    ).toBe(true);
    expect(
      isNode({
        type: 'heading',
        kind: 'notion',
        form: 'block',
        depth: 2,
        children: [{ type: 'text', value: 'Introduction' }],
      }),
    ).toBe(true);
    expect(
      isNode({
        type: 'blockquote',
        kind: 'notion',
        form: 'block',
        children: [
          { type: 'callout', kind: 'notion', form: 'block', children: [] },
        ],
      }),
    ).toBe(true);
    expect(
      isMarkdownShape({
        type: 'future',
        kind: 'custom',
        form: 'block',
        children: [],
      }),
    ).toBe(false);
    expect(
      isNode({
        type: 'list',
        kind: 'custom',
        form: 'block',
        children: [
          { type: 'widget', kind: 'custom', form: 'block', children: [] },
        ],
      }),
    ).toBe(true);
    expect(
      isNode({
        type: 'paragraph',
        kind: 'custom',
        form: 'block',
        children: [
          { type: 'widget', kind: 'custom', form: 'block', children: [] },
        ],
      }),
    ).toBe(true);
  });

  it('should accept application HTML in both native literal contexts', () => {
    for (const form of ['inline', 'block']) {
      const node: unknown = {
        type: 'html',
        kind: 'notion',
        form,
        value: '<i>x</i>',
      };

      if (!isNode(node)) {
        throw new Error('Expected application HTML');
      }

      expect(isMarkdownShape(node)).toBe(true);
    }

    expect(
      isNativeNode({ type: 'text', kind: 'common', value: 'native' }),
    ).toBe(true);
    expect(getTextContent({ type: 'image', url: '/image', alt: null })).toBe(
      '',
    );
    expect(
      isNode({ type: 'html', kind: 'custom', form: 'document', children: [] }),
    ).toBe(true);
  });

  it('should retain recursive phrasing for classified native formatting', () => {
    const strong: unknown = {
      type: 'strong',
      kind: 'notion',
      form: 'inline',
      children: [{ type: 'text', value: 'Important' }],
    };

    if (!isNode(strong)) {
      throw new Error('Expected classified strong emphasis');
    }

    expect(isMarkdownShape(strong)).toBe(true);
  });
});
