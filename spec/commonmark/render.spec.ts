import { describe, expect, it } from 'vitest';

import { renderHtml } from './render';

describe('CommonMark HTML adapter', () => {
  it('should render independent native shapes without changing the tree', () => {
    const tree = {
      type: 'root',
      children: [
        {
          type: 'heading',
          depth: 2,
          children: [{ type: 'text', value: '<Title>' }],
        },
        {
          type: 'paragraph',
          children: [
            {
              type: 'strong',
              children: [{ type: 'inlineCode', value: '**x**' }],
            },
            { type: 'break' },
            {
              type: 'link',
              url: '/a b',
              title: '',
              children: [{ type: 'image', url: 'x', alt: 'A&B' }],
            },
          ],
        },
        { type: 'code', lang: 'js', value: '\nx\n' },
        { type: 'html', value: '<div>raw</div>' },
        { type: 'thematicBreak' },
      ],
    };
    const before = structuredClone(tree);

    const html = renderHtml(tree);

    expect(html).toBe(
      '<h2>&lt;Title&gt;</h2>\n<p><strong><code>**x**</code></strong><br />\n<a href="/a%20b" title=""><img src="x" alt="A&amp;B" /></a></p>\n<pre><code class="language-js">\nx\n\n</code></pre>\n<div>raw</div>\n<hr />\n',
    );
    expect(tree).toEqual(before);
  });

  it('should distinguish tight and loose lists and retains ordered starts', () => {
    const paragraph = {
      type: 'paragraph',
      children: [{ type: 'text', value: 'item' }],
    };
    const tight = {
      type: 'list',
      ordered: false,
      spread: false,
      children: [{ type: 'listItem', children: [paragraph] }],
    };
    const loose = {
      type: 'list',
      ordered: true,
      start: 3,
      spread: true,
      children: [{ type: 'listItem', children: [paragraph, tight] }],
    };

    expect(renderHtml({ type: 'root', children: [tight, loose] })).toBe(
      '<ul>\n<li>item</li>\n</ul>\n<ol start="3">\n<li>\n<p>item</p>\n<ul>\n<li>item</li>\n</ul>\n</li>\n</ol>\n',
    );
  });

  it('should use the first semantic definition and preserves reference labels', () => {
    const tree = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'linkReference',
              identifier: 'id',
              referenceType: 'full',
              children: [
                { type: 'emphasis', children: [{ type: 'text', value: 'x' }] },
              ],
            },
            {
              type: 'imageReference',
              identifier: 'id',
              referenceType: 'shortcut',
              alt: 'y',
            },
          ],
        },
        { type: 'definition', identifier: 'id', url: '/%20', title: 'T' },
        { type: 'definition', identifier: 'id', url: '/wrong' },
      ],
    };

    expect(renderHtml(tree)).toBe(
      '<p><a href="/%20" title="T"><em>x</em></a><img src="/%20" alt="y" title="T" /></p>\n',
    );
  });

  it.each([
    { type: 'paragraph', content: [{ text: 'legacy' }] },
    { type: 'unknown', children: [] },
    { type: 'paragraph', kind: 'notion', children: [] },
    { type: 'heading', depth: 9, children: [] },
    { type: 'linkReference', identifier: 'missing', children: [] },
  ])(
    'should reject unsupported or damaged nodes without repairing them: $type',
    (node) => {
      expect(() => renderHtml({ type: 'root', children: [node] })).toThrow(
        TypeError,
      );
    },
  );

  it('should detect seeded semantic damage rather than canonicalizing it away', () => {
    const expected = '<h2>x</h2>\n';
    const valid = {
      type: 'root',
      children: [
        { type: 'heading', depth: 2, children: [{ type: 'text', value: 'x' }] },
      ],
    };
    const damaged = {
      type: 'root',
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: 'x' }] },
      ],
    };

    expect(renderHtml(valid)).toBe(expected);
    expect(renderHtml(damaged)).not.toBe(expected);
  });
  it('should preserve empty literals, raw HTML contexts, and nested tight item boundaries', () => {
    const paragraph = {
      type: 'paragraph',
      children: [{ type: 'text', value: 'item' }],
    };
    const emptyList = {
      type: 'list',
      ordered: true,
      start: 1,
      children: [{ type: 'listItem', children: [] }],
    };
    const tree = {
      type: 'root',
      kind: 'common',
      children: [
        { type: 'code', value: '', lang: null },
        { type: 'html', value: '<div>\n' },
        {
          type: 'paragraph',
          children: [
            { type: 'html', value: '<i></i>' },
            { type: 'image', url: '/x', alt: null },
          ],
        },
        { type: 'blockquote', children: [paragraph] },
        {
          type: 'list',
          ordered: false,
          children: [{ type: 'listItem', children: [paragraph, emptyList] }],
        },
      ],
    };

    expect(renderHtml(tree)).toBe(
      '<pre><code></code></pre>\n<div>\n<p><i></i><img src="/x" alt="" /></p>\n<blockquote>\n<p>item</p>\n</blockquote>\n<ul>\n<li>item\n<ol>\n<li></li>\n</ol>\n</li>\n</ul>\n',
    );
  });

  it.each([undefined, null, [], 3, { type: 'page', children: [] }])(
    'should reject a non-native root: %j',
    (tree) => {
      expect(() => renderHtml(tree)).toThrow(TypeError);
    },
  );

  it.each([
    { type: 'text' },
    { type: 'code', value: '', lang: false },
    { type: 'list', children: [] },
    { type: 'list', ordered: true, start: 'three', children: [] },
    {
      type: 'list',
      ordered: false,
      children: [{ type: 'paragraph', children: [] }],
    },
    ...[undefined, 1.5, 0].map((depth) => ({
      type: 'heading',
      depth,
      children: [],
    })),
  ])('should reject malformed rendering fields: %j', (node) => {
    expect(() => renderHtml({ type: 'root', children: [node] })).toThrow(
      TypeError,
    );
  });

  it('should render absent and null optional list and image fields without inventing values', () => {
    const tree = {
      type: 'root',
      children: [
        { type: 'list', ordered: true, children: [] },
        { type: 'list', ordered: true, start: null, children: [] },
        {
          type: 'paragraph',
          children: [
            {
              type: 'imageReference',
              identifier: 'id',
              referenceType: 'shortcut',
            },
          ],
        },
        { type: 'definition', identifier: 'id', url: '/x', title: null },
      ],
    };

    expect(renderHtml(tree)).toBe(
      '<ol>\n</ol>\n<ol>\n</ol>\n<p><img src="/x" alt="" /></p>\n',
    );
  });
});
