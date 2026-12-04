import { describe, expect, it } from 'vitest';

import { parse, stringify } from '#index';
import { isMarkdownShape, normalize } from '#tree';

import type { Adapter, CustomBlock, MdcxRoot } from '#index';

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
  it('should retain native heading syntax through the default body writer', () => {
    const heading: Adapter = {
      custom: {
        parse: () => null,
        stringify: (node, context) => context.defaultStringify(node),
      },
    };
    const ast = parse('## **Native heading**').json();

    const output = stringify(ast, { adapters: { heading } });
    expect(normalize(parse(output).json())).toEqual(normalize(ast));
    expect(output).toContain('## ');
    expect(output).toContain('**Native heading**');
  });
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
  it('should bypass an untyped recognizer only for default roots and retain its descendant hooks', () => {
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
        stringify: (node, context) => `BOX(${context.defaultStringify(node)})`,
      },
    };
    const ast = parse('> inner', { adapters: { wrapper } }).json();

    expect(ast).toMatchObject({
      children: [
        {
          type: 'wrapper',
          children: [
            {
              type: 'blockquote',
              children: [
                {
                  type: 'wrapper',
                  children: [
                    { type: 'paragraph', children: [{ value: 'inner' }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    const output = stringify(
      { type: 'root', children: ast.children },
      { adapters: { wrapper }, includes: [] },
    );
    expect(normalize(parse(output).json())).toEqual(
      normalize(parse('BOX(> BOX(inner))').json()),
    );
    expect(output).not.toContain('::');
  });
  it('should keep explicitly selected namespaces separate from same-type adapters', () => {
    const source = ':: other:notice\n  NOTICE: Literal\n;;';
    const ast = parse(source, { adapters: { notice } }).json();

    expect(normalize(ast)).toEqual(normalize(parse(source).json()));
    expect(stringify(ast, { adapters: { notice } })).toBe(stringify(ast));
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

  it('should inherit omission through individual block and inline writer helpers', () => {
    const adapter: Adapter<CustomBlock<string>> = {
      custom: {
        parse: () => null,
        stringify: (node, context) =>
          `${context.stringifyInline([{ type: 'strong', ref: 'bold', children: [{ type: 'text', value: 'Prefix' }] }])}: ${context.stringifyBlock(node.children.at(0)!)}`,
      },
    };
    const ast = parse(
      ':: custom:notice#outer\n  :: common: #paragraph Body ;;\n;;',
    ).json();

    const output = stringify(ast, {
      adapters: { notice: adapter },
      includes: [],
    });
    expect(normalize(parse(output).json())).toEqual(
      normalize(parse('**Prefix**: Body').json()),
    );
    expect(output).not.toContain('#bold');
    expect(output).not.toContain('::');
    expect(stringify(ast, { adapters: { notice: adapter } })).toContain(
      '#bold',
    );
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

  it('should inherit registered adapters through explicit recursive block helpers', () => {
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
        stringify: (node, context) => context.stringifyBlocks(node.children),
      },
    };
    const adapters = { box, notice };
    const source =
      ':: custom:box#box\n  :: custom:notice#nested\n    NOTICE: Nested\n  ;;\n;;';
    const ast = parse(source, { adapters }).json();

    expect(ast).toMatchObject({
      children: [
        {
          type: 'box',
          ref: 'box',
          children: [
            {
              type: 'notice',
              ref: 'nested',
              children: [{ children: [{ value: 'Nested' }] }],
            },
          ],
        },
      ],
    });
    const output = stringify(ast, { adapters, includes: [] });

    expect(normalize(parse(output).json())).toEqual(
      normalize(parse('NOTICE: Nested').json()),
    );
    expect(output).not.toContain('::');
    expect(stringify(ast, { adapters, closingMarkers: 'all' })).toContain(
      '#nested',
    );
  });

  it('should let default helpers bypass the current hook while retaining descendant hooks', () => {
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
        stringify: (node, context) => context.defaultStringify(node),
      },
    };
    const adapters = { box, notice };
    const source =
      ':: custom:box\n  > :: custom:notice\n  >   NOTICE: Nested\n  > ;;\n;;';
    const ast = parse(source, { adapters }).json();

    expect(ast).toMatchObject({
      children: [
        {
          type: 'box',
          children: [
            {
              type: 'blockquote',
              children: [
                {
                  type: 'notice',
                  children: [{ children: [{ value: 'Nested' }] }],
                },
              ],
            },
          ],
        },
      ],
    });
    const output = stringify(ast, { adapters, includes: [] });
    expect(normalize(parse(output).json())).toEqual(
      normalize(parse('> NOTICE: Nested').json()),
    );
    expect(output).not.toContain('::');
  });

  it('should use default serialization when a custom writer returns null', () => {
    const adapters = {
      notice: {
        ...notice,
        custom: { ...notice.custom!, stringify: () => null },
      },
    };
    const ast = parse(':: custom:notice\n  **Native body**\n;;').json();

    expect(stringify(ast, { adapters })).toBe(stringify(ast));
  });

  it('should leave strict CommonMark parsing and serialization unaffected', () => {
    const source = 'NOTICE: **Literal**';
    const ast = parse(source, {
      profile: 'commonmark',
      adapters: { notice },
    }).json();

    expect(normalize(ast)).toEqual(
      normalize(parse(source, { profile: 'commonmark' }).json()),
    );
    expect(
      stringify(ast, { profile: 'commonmark', adapters: { notice } }),
    ).toBe(stringify(ast, { profile: 'commonmark' }));
    expect(() =>
      stringify(parse(':: custom:notice\n  Content\n;;'), {
        profile: 'commonmark',
        adapters: { notice },
        includes: [],
      }),
    ).toThrow();
  });
  it('should parse and render custom body syntax inside a package-owned annotation', () => {
    const source =
      ':: custom:notice { level: warning }#notice\n  NOTICE: **Read this**\n;;';
    const ast = parse(source, { adapters: { notice } }).json();

    expect(normalize(ast)).toEqual({
      type: 'root',
      children: [
        {
          type: 'notice',
          kind: 'custom',
          form: 'block',
          ref: 'notice',
          attributes: { level: 'warning' },
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'strong',
                  children: [{ type: 'text', value: 'Read this' }],
                },
              ],
            },
          ],
        },
      ],
    });
    const before = structuredClone(ast);
    const output = stringify(ast, { adapters: { notice } });

    expect(output).toContain('NOTICE: ');
    expect(output).toContain('**Read this**');
    expect(output).toContain('#notice');
    expect(normalize(parse(output, { adapters: { notice } }).json())).toEqual(
      normalize(ast),
    );
    expect(ast).toEqual(before);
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

  it('should omit envelopes and document metadata while retaining custom content', () => {
    const ast: MdcxRoot<string> = {
      type: 'page',
      kind: 'custom',
      form: 'document',
      ref: 'document',
      attributes: { title: 'Report' },
      children: [
        {
          type: 'notice',
          kind: 'custom',
          form: 'block',
          ref: 'notice',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', value: 'Content' }],
            },
          ],
        },
      ],
    };
    const output = stringify(ast, {
      adapters: { notice },
      includes: [],
    });

    expect(output).toContain('NOTICE: Content');
    expect(output).not.toContain('::');
    expect(output).not.toContain('#notice');
    expect(parse(output).json()).toMatchObject({
      type: 'root',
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

  it('should dispatch a common adapter to a native node without an explicit kind', () => {
    const heading: Adapter = {
      kind: 'common',
      custom: { parse: () => null, stringify: () => 'Custom heading' },
    };
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'heading',
          depth: 2,
          children: [{ type: 'text', value: 'Original' }],
        },
      ],
    };

    expect(stringify(ast, { adapters: { heading } })).toBe('Custom heading');
  });

  it('should indent a one-line custom body that begins with a control marker', () => {
    const adapters = {
      notice: {
        ...notice,
        custom: { ...notice.custom!, stringify: () => ';; NOTICE' },
      },
    };
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'notice',
          kind: 'custom',
          form: 'block',
          attributes: { level: 'warning' },
          children: [],
        },
      ],
    };

    expect(stringify(ast, { adapters, includes: ['type', 'attributes'] })).toBe(
      ':: custom:notice { level: warning }\n  ;; NOTICE',
    );
  });
});
