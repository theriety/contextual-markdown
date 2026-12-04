import { describe, expect, it } from 'vitest';

import { parse } from '#index';
import { isMarkdownShape, normalize } from '#tree';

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
    stringify: (node, context) => {
      const paragraph = node.children.at(0);
      if (
        !paragraph ||
        !isMarkdownShape(paragraph) ||
        paragraph.type !== 'paragraph'
      ) {
        throw new Error('Expected notice paragraph');
      }

      return `NOTICE: ${context.stringifyInline(paragraph.children)}`;
    },
  },
};

describe('custom adapter bodies', () => {
  it('should dispatch an explicit common selector to a common adapter without an explicit AST kind', () => {
    const heading: Adapter = {
      kind: 'common',
      custom: {
        parse: () => ({
          type: 'heading',
          depth: 2,
          children: [{ type: 'text', value: 'Custom heading' }],
        }),
        stringify: () => null,
      },
    };

    expect(
      normalize(
        parse(':: common:heading\n# Original\n;;', {
          adapters: { heading },
        }).json(),
      ),
    ).toEqual({
      type: 'root',
      children: [
        {
          type: 'heading',
          depth: 2,
          children: [{ type: 'text', value: 'Custom heading' }],
        },
      ],
    });
  });

  it.each([{ defaultNodeKind: 'other' }, { resolveNodeKind: () => 'other' }])(
    'should respect resolved namespaces for an unqualified typed selector: %j',
    (options) => {
      const source = ':: notice\n  NOTICE: Literal\n;;';
      const ast = parse(source, { ...options, adapters: { notice } }).json();

      expect(normalize(ast)).toEqual(normalize(parse(source, options).json()));
      expect(ast.children.at(0)).toMatchObject({
        type: 'notice',
        kind: 'other',
      });
    },
  );

  it('should accept native HTML returned as block content', () => {
    const html: Adapter = {
      custom: {
        parse: (body) =>
          body === 'HTML' ? { type: 'html', value: '<div>Custom</div>' } : null,
        stringify: () => null,
      },
    };

    expect(normalize(parse('HTML', { adapters: { html } }).json())).toEqual({
      type: 'root',
      children: [{ type: 'html', value: '<div>Custom</div>' }],
    });
  });

  it('should accept normalized hook attributes while retaining source identity and unrelated metadata', () => {
    const adapter: Adapter<CustomBlock<string>> = {
      custom: {
        parse: () => ({
          type: 'notice',
          kind: 'custom',
          form: 'block',
          ref: 'hook-ref',
          attributes: { level: 'WARNING' },
          children: [],
        }),
        stringify: () => '',
      },
    };
    const ast = parse(
      ':: custom:notice { level: warning, retained: true }#source-ref\n  Body\n;;',
      { adapters: { notice: adapter } },
    ).json();

    expect(ast).toMatchObject({
      children: [
        {
          type: 'notice',
          kind: 'custom',
          ref: 'source-ref',
          attributes: { level: 'WARNING', retained: true },
        },
      ],
    });
  });

  it('should apply post-parse transformations once after recursive custom body parsing', () => {
    const ast = parse(':: custom:notice\n  NOTICE: Content\n;;', {
      adapters: { notice },
      onNode: (node) =>
        node.type === 'text' && 'value' in node
          ? { ...node, value: `${node.value}!` }
          : node,
    }).json();

    expect(ast).toMatchObject({
      children: [
        { type: 'notice', children: [{ children: [{ value: 'Content!' }] }] },
      ],
    });
  });

  it('should expose annotation metadata to a parser while preserving its envelope', () => {
    const adapter: Adapter<CustomBlock<string>> = {
      custom: {
        parse: (body, context) => ({
          type: 'notice',
          kind: 'custom',
          form: 'block',
          children: [
            {
              type: 'paragraph',
              children: context.parseInline(
                `${JSON.stringify(context.attributes.level)}: ${context.ref}: ${body}`,
              ),
            },
          ],
        }),
        stringify: () => null,
      },
    };
    const ast = parse(
      ':: custom:notice { level: warning }#identity\n  Content\n;;',
      { adapters: { notice: adapter } },
    ).json();

    expect(ast).toMatchObject({
      children: [
        {
          type: 'notice',
          kind: 'custom',
          ref: 'identity',
          attributes: { level: 'warning' },
          children: [{ children: [{ value: '"warning": identity: Content' }] }],
        },
      ],
    });
  });

  it('should preserve native parsing when every untyped recognizer declines', () => {
    expect(
      normalize(parse('Ordinary **content**', { adapters: { notice } }).json()),
    ).toEqual(normalize(parse('Ordinary **content**').json()));
  });

  it('should infer custom descendants inside a named container with no registered adapter', () => {
    const ast = parse(':: custom:box #box\n  NOTICE: Nested\n;;', {
      adapters: { notice },
    }).json();

    expect(ast).toMatchObject({
      children: [
        {
          type: 'box',
          kind: 'custom',
          ref: 'box',
          children: [
            {
              type: 'notice',
              kind: 'custom',
              children: [{ children: [{ value: 'Nested' }] }],
            },
          ],
        },
      ],
    });
  });

  it('should recognize untyped content in registry order and stop at the first match', () => {
    const other: Adapter<CustomBlock<string>> = {
      ...notice,
      custom: {
        ...notice.custom!,
        parse: (body, context) => ({
          type: 'other',
          kind: 'custom',
          form: 'block',
          children: [
            { type: 'paragraph', children: context.parseInline(body) },
          ],
        }),
      },
    };

    expect(
      parse('NOTICE: Content', { adapters: { notice, other } }).json(),
    ).toMatchObject({
      children: [
        { type: 'notice', children: [{ children: [{ value: 'Content' }] }] },
      ],
    });
    expect(
      parse('NOTICE: Content', { adapters: { other, notice } }).json(),
    ).toMatchObject({
      children: [
        {
          type: 'other',
          children: [{ children: [{ value: 'NOTICE: Content' }] }],
        },
      ],
    });
  });

  it('should use native fallback when a typed adapter declines without trying unrelated adapters', () => {
    const output = parse(':: custom:notice\n  Ordinary content\n;;', {
      adapters: {
        notice,
        other: {
          custom: {
            parse: () => {
              throw new Error('Unrelated adapter must not run');
            },
            stringify: () => null,
          },
        },
      },
    }).json();

    expect(normalize(output)).toEqual({
      type: 'root',
      children: [
        {
          type: 'notice',
          kind: 'custom',
          form: 'block',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', value: 'Ordinary content' }],
            },
          ],
        },
      ],
    });
  });

  it('should pass the adjacent unindented line of an empty named body to its adapter', () => {
    const ast = parse(':: notice\nNOTICE: Adjacent\n;;', {
      adapters: { notice },
    }).json();

    expect(normalize(ast)).toEqual({
      type: 'root',
      children: [
        {
          type: 'notice',
          kind: 'custom',
          form: 'block',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', value: 'Adjacent' }],
            },
          ],
        },
      ],
    });
  });
});
