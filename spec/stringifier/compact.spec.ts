import { describe, expect, it } from 'vitest';

import { parse, stringify } from '#index';
import { stringifyInlineContent } from '#stringify';
import { normalize } from '#tree';

import type { Adapter, CustomBlock, MdcxRoot } from '#index';

const page: MdcxRoot = {
  type: 'page',
  kind: 'custom',
  form: 'document',
  ref: 'page',
  attributes: { title: 'Report' },
  children: [
    {
      type: 'notice',
      kind: 'custom',
      form: 'block',
      ref: 'notice',
      attributes: { level: 'warning' },
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: 'Content' }] },
      ],
    },
  ],
};

describe('compact output', () => {
  it('should omit an empty metadata envelope for an ordinary document', () => {
    expect(stringify(parse('Content'))).toBe('Content');
  });

  it('should exclude noninferable classifications by default without mutating the AST', () => {
    const before = structuredClone(page);
    const output = stringify(page);

    expect(output.replace(/^---\n[\s\S]*?\n---\n*/u, '')).not.toMatch(
      /custom|notice(?=\s*\{)|type:/u,
    );
    expect(output).toContain('#notice');
    expect(page).toEqual(before);
  });

  it('should retain the complete document envelope when only meta is included', () => {
    const output = stringify(page, { includes: ['meta'] });

    expect(parse(output).json()).toMatchObject({
      type: 'page',
      kind: 'custom',
      ref: 'page',
      attributes: { title: 'Report' },
    });
    expect(output).not.toContain('#notice');
    expect(output).not.toContain('level:');
    expect(output).toContain('Content');
  });

  it('should remove front matter and every annotation with an empty inclusion selection', () => {
    expect(stringify(page, { includes: [] })).toBe('Content');
  });

  it.each([
    {
      includes: ['reference'] as const,
      retained: '#notice',
      removed: /level:|custom:|---/u,
    },
    {
      includes: ['attributes'] as const,
      retained: 'level: warning',
      removed: /#notice|custom:|---/u,
    },
    {
      includes: ['type'] as const,
      retained: 'custom:notice',
      removed: /#notice|level:|---/u,
    },
  ])(
    'should independently select $includes',
    ({ includes, retained, removed }) => {
      const output = stringify(page, { includes: [...includes] });

      expect(output).toContain(retained);
      expect(output).not.toMatch(removed);
    },
  );

  it('should preserve noninferable classifications when every category is included', () => {
    const output = stringify(page, {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });

    expect(normalize(parse(output).json())).toEqual(normalize(page));
  });

  it('should omit a single-child closer without absorbing the following sibling', () => {
    const ast = parse(':: custom:box #box\n  Inside\n;;\n\nOutside').json();
    const output = stringify(ast, {
      includes: ['type', 'reference', 'closing'],
    });

    expect(output).not.toContain(';;');
    expect(normalize(parse(output).json())).toMatchObject({ type: 'root' });
    expect(
      stringify(ast, {
        includes: ['type', 'reference', 'closing'],
        closingMarkers: 'all',
      }),
    ).toContain(';;');
    expect(
      stringify(ast, {
        includes: ['type', 'reference'],
        closingMarkers: 'all',
      }),
    ).not.toContain(';;');
  });

  it('should emit item references without native container envelopes and retain nested items', () => {
    const ast = parse('- First\n  - Nested\n- Second').json();
    const list = ast.children.at(0);
    if (list?.type !== 'list' || !('ordered' in list)) {
      throw new Error('Expected list');
    }
    const annotated: MdcxRoot<string> = {
      ...ast,
      children: [
        {
          ...list,
          children: list.children.map((item, index) => ({
            ...item,
            ref: `item-${index}`,
          })),
        },
      ],
    };
    const output = stringify(annotated);

    expect(output).toContain(':: #item-0\n- First');
    expect(output).toContain(':: #item-1\n- Second');
    expect(output).not.toMatch(/common:|listItem|ordered:|spread:/u);
    expect(normalize(parse(output).json())).toEqual(normalize(annotated));
  });

  it('should preserve distinct container and item identities in compact lists', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'list',
          ref: 'list',
          attributes: { color: 'red' },
          ordered: false,
          spread: false,
          children: [
            {
              type: 'listItem',
              ref: 'item',
              spread: false,
              children: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'Item' }],
                },
              ],
            },
          ],
        },
      ],
    };
    const output = stringify(ast);

    expect(normalize(parse(output).json())).toEqual(normalize(ast));
  });

  it.each([true, false])(
    'should infer item ordered=%s from its parent list while retaining unrelated attributes',
    (ordered) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'list',
            ordered,
            start: ordered ? 1 : null,
            spread: false,
            children: [
              {
                type: 'listItem',
                spread: false,
                attributes: { ordered, color: 'red' },
                children: [
                  {
                    type: 'paragraph',
                    children: [{ type: 'text', value: 'Item' }],
                  },
                ],
              },
            ],
          },
        ],
      };
      const output = stringify(ast);

      expect(output).not.toContain('ordered:');
      expect(output).toContain('color: red');
      expect(output).toContain(ordered ? '1. Item' : '- Item');
      expect(parse(output).json()).toMatchObject({
        children: [
          {
            type: 'list',
            ordered,
            children: [{ type: 'listItem', attributes: { color: 'red' } }],
          },
        ],
      });
    },
  );

  it('should preserve table row and cell references with escaped pipes when closers are excluded', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'table',
          align: [null],
          children: [
            {
              type: 'tableRow',
              children: [
                {
                  type: 'tableCell',
                  children: [{ type: 'text', value: 'Header' }],
                },
              ],
            },
            {
              type: 'tableRow',
              ref: 'row',
              children: [
                {
                  type: 'tableCell',
                  ref: 'cell',
                  attributes: { color: 'blue' },
                  children: [{ type: 'inlineCode', value: 'a|b' }],
                },
              ],
            },
          ],
        },
      ],
    };
    const output = stringify(ast, { includes: ['reference', 'attributes'] });

    expect(output).not.toContain(';;');
    expect(output).toContain('#row');
    expect(output).toContain('#cell');
    expect(normalize(parse(output).json())).toEqual(normalize(ast));
  });

  it('should omit only attributes reconstructed by the existing custom parse and stringify pair', () => {
    const notice: Adapter<CustomBlock<string>> = {
      custom: {
        parse: (body) =>
          body.startsWith('NOTICE: ')
            ? {
                type: 'notice',
                kind: 'custom',
                form: 'block',
                attributes: { caption: body.slice(8) },
                children: [],
              }
            : null,
        stringify: (node) => {
          const caption = node.attributes?.caption;
          if (typeof caption !== 'string') {
            throw new TypeError('Expected caption');
          }

          return `NOTICE: ${caption}`;
        },
      },
    };
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'notice',
          kind: 'custom',
          form: 'block',
          ref: 'id',
          attributes: { caption: 'Hello', retained: true },
          children: [],
        },
      ],
    };
    const before = structuredClone(ast);
    const output = stringify(ast, { adapters: { notice } });

    expect(output).not.toContain('caption:');
    expect(output).toContain('retained: true');
    expect(normalize(parse(output, { adapters: { notice } }).json())).toEqual(
      normalize(ast),
    );
    expect(ast).toEqual(before);
  });

  it.each([
    '',
    'Unrecognized',
    'First\n\nSecond',
    'OTHER: Hello',
    'NAMESPACE: Hello',
  ])(
    'should retain attributes when the rendered body cannot infer the same node: %s',
    (body) => {
      const notice: Adapter<CustomBlock<string>> = {
        custom: {
          parse: () => null,
          stringify: () => body,
        },
      };
      const other: Adapter<CustomBlock<string>> = {
        kind: 'other',
        custom: {
          parse: (source) =>
            source.startsWith('OTHER:') || source.startsWith('NAMESPACE:')
              ? {
                  type: source.startsWith('OTHER:') ? 'other' : 'notice',
                  kind: 'other',
                  form: 'block',
                  attributes: { caption: 'Hello' },
                  children: [],
                }
              : null,
          stringify: () => null,
        },
      };
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'notice',
            kind: 'custom',
            form: 'block',
            attributes: { caption: 'Hello' },
            children: [],
          },
        ],
      };
      const output = stringify(ast, {
        adapters: { notice, other },
        includes: ['type', 'attributes'],
      });

      expect(output).toContain('caption: Hello');
    },
  );

  it('should retain native attributes when a paired adapter declines body inference', () => {
    const paragraph: Adapter = {
      custom: {
        parse: () => null,
        stringify: (node, context) => context.defaultStringify(node),
      },
    };
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          attributes: { color: 'red' },
          children: [{ type: 'text', value: 'Native' }],
        },
      ],
    };
    const output = stringify(ast, { adapters: { paragraph } });

    expect(normalize(parse(output).json())).toEqual(normalize(ast));
  });

  it('should preserve nested inline references inside native formatting by default', () => {
    const output = stringifyInlineContent([
      {
        type: 'strong',
        children: [{ type: 'text', value: 'x', ref: 'child' }],
      },
    ]);

    expect(parse(output).json()).toMatchObject({
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'strong',
              children: [{ type: 'text', value: 'x', ref: 'child' }],
            },
          ],
        },
      ],
    });
  });

  it('should force table and block closers without leaking excluded references', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          ref: 'paragraph',
          children: [{ type: 'text', value: 'Before' }],
        },
        {
          type: 'table',
          align: [null],
          children: [
            {
              type: 'tableRow',
              kind: 'common',
              ref: 'row',
              children: [
                {
                  type: 'tableCell',
                  kind: 'common',
                  ref: 'cell',
                  children: [{ type: 'text', value: 'Header' }],
                },
              ],
            },
          ],
        },
      ],
    };
    const output = stringify(ast, {
      includes: ['type', 'closing'],
      closingMarkers: 'all',
    });

    expect(output.match(/;;/gu)).toHaveLength(4);
    expect(output).not.toMatch(/#paragraph|#row|#cell/u);
    expect(parse(output).json()).toMatchObject({
      children: [
        { type: 'paragraph' },
        {
          type: 'table',
          children: [
            {
              type: 'tableRow',
              children: [
                { type: 'tableCell', children: [{ value: 'Header' }] },
              ],
            },
          ],
        },
      ],
    });
  });

  it.each([
    '/guide',
    'https://example.com/a?x=1&y=2',
    '/balanced(one)',
    '/unbalanced)',
    '/space name',
    String.raw`/back\slash`,
    '/a<b>',
  ])('should preserve the exact destination %j', (url) => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'link', url, children: [{ type: 'text', value: 'Read' }] },
            { type: 'text', value: ' ' },
            { type: 'image', url, alt: 'Image' },
          ],
        },
      ],
    };
    const output = stringify(ast, { includes: [] });

    expect(normalize(parse(output).json())).toEqual(normalize(ast));
    if (!/[\s<>]/u.test(url)) {
      expect(output).not.toContain('(<');
    }
  });
});
