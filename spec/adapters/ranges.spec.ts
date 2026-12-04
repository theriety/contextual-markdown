import { describe, expect, it } from 'vitest';

import { parse } from '#index';

import type { Adapter, CustomBlock } from '#index';

describe('custom body source ranges', () => {
  it('should retain document coordinates for an unchanged inline body', () => {
    const box: Adapter<CustomBlock<string>> = {
      custom: {
        parse: (body, context) => ({
          type: 'box',
          kind: 'custom',
          form: 'block',
          children: [
            { type: 'paragraph', children: context.parseInline(body) },
          ],
        }),
        stringify: () => null,
      },
    };
    const source = ':: custom:box\n  **Content**\n;;';
    const ast = parse(source, { adapters: { box } }).json();

    expect(ast.children.at(0)).toMatchObject({
      children: [
        {
          children: [
            {
              type: 'strong',
              range: {
                start: { offset: source.indexOf('**'), line: 2, column: 3 },
              },
              children: [
                {
                  value: 'Content',
                  range: {
                    start: {
                      offset: source.indexOf('Content'),
                      line: 2,
                      column: 5,
                    },
                  },
                },
              ],
            },
          ],
        },
      ],
    });
  });
  it.each(['parseBlocks', 'defaultParse'] as const)(
    'should retain document coordinates for an unchanged body passed to %s',
    (helper) => {
      const box: Adapter<CustomBlock<string>> = {
        custom: {
          parse: (body, context) =>
            context.type === 'box'
              ? {
                  type: 'box',
                  kind: 'custom',
                  form: 'block',
                  children: context[helper](body),
                }
              : null,
          stringify: () => null,
        },
      };
      const source = 'Before\n\n:: custom:box\n  Content\n;;';
      const ast = parse(source, { adapters: { box } }).json();

      expect(ast.children.at(1)).toMatchObject({
        range: { start: { offset: source.indexOf('::'), line: 3, column: 1 } },
        children: [
          {
            range: {
              start: { offset: source.indexOf('Content'), line: 4, column: 3 },
            },
            children: [
              {
                value: 'Content',
                range: {
                  start: {
                    offset: source.indexOf('Content'),
                    line: 4,
                    column: 3,
                  },
                },
              },
            ],
          },
        ],
      });
    },
  );

  it.each(['parseBlocks', 'defaultParse'] as const)(
    'should omit synthetic descendant ranges from %s while retaining the source envelope',
    (helper) => {
      const box: Adapter<CustomBlock<string>> = {
        custom: {
          parse: (body, context) =>
            context.type === 'box'
              ? {
                  type: 'box',
                  kind: 'custom',
                  form: 'block',
                  children: context[helper](`Generated ${body}`),
                }
              : null,
          stringify: () => null,
        },
      };
      const source = 'Before\n\n:: custom:box\n  Content\n;;';
      const ast = parse(source, { adapters: { box } }).json();
      const block = ast.children.at(1);
      const paragraph = block && 'children' in block && block.children.at(0);

      expect(block).toMatchObject({
        range: { start: { offset: source.indexOf('::') } },
        children: [{ children: [{ value: 'Generated Content' }] }],
      });
      expect(paragraph).not.toHaveProperty('range');
      expect(
        paragraph && 'children' in paragraph && paragraph.children.at(0),
      ).not.toHaveProperty('range');
    },
  );

  it('should omit synthetic inline positions while retaining the source block position', () => {
    const box: Adapter<CustomBlock<string>> = {
      custom: {
        parse: (body, context) => ({
          type: 'box',
          kind: 'custom',
          form: 'block',
          children: [
            { type: 'paragraph', children: context.parseInline(`**${body}**`) },
          ],
        }),
        stringify: () => null,
      },
    };
    const source = ':: custom:box\n  Content\n;;';
    const ast = parse(source, { adapters: { box } }).json();

    expect(ast.children.at(0)).toMatchObject({
      range: { start: { offset: 0 } },
    });
    const encoded = JSON.stringify(ast.children.at(0));
    expect(encoded.match(/"range"/g)).toHaveLength(1);
    expect(ast.children.at(0)).toMatchObject({
      children: [
        { children: [{ type: 'strong', children: [{ value: 'Content' }] }] },
      ],
    });
  });
});
