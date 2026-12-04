import { describe, expect, it } from 'vitest';

import { parse } from '#index';
import { normalize } from '#tree';

import type { Adapter, CustomBlock } from '#index';

const notice: Adapter<CustomBlock<string>> = {
  kind: 'custom',
  custom: {
    parse: (body, context) =>
      body.startsWith('NOTICE: ')
        ? {
            type: 'notice',
            kind: 'custom',
            form: 'block',
            children: [
              {
                type: 'paragraph',
                children: context.parseInline(body.slice(8)),
              },
            ],
          }
        : null,
    stringify: () => null,
  },
};

describe('adapter recursion helpers', () => {
  it('should bypass an untyped recognizer only for default roots while recognizing its descendants', () => {
    const wrapper: Adapter<CustomBlock<string>> = {
      custom: {
        parse: (body, context) =>
          body.startsWith('>') || body.startsWith('inner')
            ? {
                type: 'wrapper',
                kind: 'custom',
                form: 'block',
                children: context.defaultParse(body),
              }
            : null,
        stringify: () => null,
      },
    };

    const ast = parse('> inner', { adapters: { wrapper } }).json();

    expect(normalize(ast)).toEqual({
      type: 'root',
      children: [
        {
          type: 'wrapper',
          kind: 'custom',
          form: 'block',
          children: [
            {
              type: 'blockquote',
              children: [
                {
                  type: 'wrapper',
                  kind: 'custom',
                  form: 'block',
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'text', value: 'inner' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should inherit registered adapters through the explicit block helper', () => {
    const box: Adapter<CustomBlock<string>> = {
      kind: 'custom',
      custom: {
        parse: (body, context) =>
          context.type === 'box'
            ? {
                type: 'box',
                kind: 'custom',
                form: 'block',
                children: context.parseBlocks(body),
              }
            : null,
        stringify: () => null,
      },
    };
    const source =
      ':: custom:box#box\n  :: custom:notice#nested\n    NOTICE: Nested\n  ;;\n;;';

    const ast = parse(source, { adapters: { box, notice } }).json();

    expect(normalize(ast)).toEqual({
      type: 'root',
      children: [
        {
          type: 'box',
          kind: 'custom',
          form: 'block',
          ref: 'box',
          children: [
            {
              type: 'notice',
              kind: 'custom',
              form: 'block',
              ref: 'nested',
              children: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'Nested' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should let the default helper bypass the current hook while retaining nested hooks', () => {
    const box: Adapter<CustomBlock<string>> = {
      kind: 'custom',
      custom: {
        parse: (body, context) =>
          context.type === 'box'
            ? {
                type: 'box',
                kind: 'custom',
                form: 'block',
                children: context.defaultParse(body),
              }
            : null,
        stringify: () => null,
      },
    };
    const source =
      ':: custom:box\n  > :: custom:notice\n  >   NOTICE: Nested\n  > ;;\n;;';

    const ast = parse(source, { adapters: { box, notice } }).json();

    expect(normalize(ast)).toEqual({
      type: 'root',
      children: [
        {
          type: 'box',
          kind: 'custom',
          form: 'block',
          children: [
            {
              type: 'blockquote',
              children: [
                {
                  type: 'notice',
                  kind: 'custom',
                  form: 'block',
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'text', value: 'Nested' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should drop invented positions from every descendant of a rewritten block body', () => {
    const box: Adapter<CustomBlock<string>> = {
      custom: {
        parse: (body, context) =>
          context.type === 'box'
            ? {
                type: 'box',
                kind: 'custom',
                form: 'block',
                children: context.parseBlocks(`> **${body}**`),
              }
            : null,
        stringify: () => null,
      },
    };
    const source = ':: custom:box\n  Content\n;;';

    const block = parse(source, { adapters: { box } }).json().children.at(0);

    expect(block).toEqual({
      type: 'box',
      kind: 'custom',
      form: 'block',
      attributes: {},
      range: {
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 3, column: 3, offset: source.length },
      },
      children: [
        {
          type: 'blockquote',
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'strong',
                  children: [{ type: 'text', value: 'Content' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should keep a native body when the matching registration has no custom codec', () => {
    const source = ':: custom:notice\n  NOTICE: Literal\n;;';

    const ast = parse(source, { adapters: { notice: { kind: 'custom' } } });

    expect(normalize(ast.json())).toEqual(normalize(parse(source).json()));
  });

  it('should keep an explicitly selected namespace separate from a same-type adapter', () => {
    const source = ':: other:notice\n  NOTICE: Literal\n;;';

    const ast = parse(source, { adapters: { notice } }).json();

    expect(normalize(ast)).toEqual(normalize(parse(source).json()));
  });
});
