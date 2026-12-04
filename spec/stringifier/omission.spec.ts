import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { stringify, stringifyInlineContent } from '#stringify';
import { normalize } from '#tree';

import type { MdcxRoot } from '#types/ast';

describe('annotation inclusion filtering', () => {
  it('should unwrap an application named link without requiring native link fields', () => {
    const output = stringifyInlineContent(
      [
        {
          type: 'link',
          kind: 'custom',
          form: 'inline',
          children: [{ type: 'text', value: 'label' }],
        },
      ],
      { includes: [] },
    );

    expect(output).toBe('label');
  });

  it('should retain strict CommonMark rejection of annotated text during omission', () => {
    expect(() =>
      stringifyInlineContent(
        [{ type: 'text', ref: 'annotated', value: 'Text' }],
        { profile: 'commonmark', includes: [] },
      ),
    ).toThrow();
  });

  it('should still reject an empty native paragraph when omitting annotations', () => {
    expect(() =>
      stringify(
        { type: 'root', children: [{ type: 'paragraph', children: [] }] },
        { includes: [] },
      ),
    ).toThrow();
  });

  it('should preserve formatting across annotated text and wrapper boundaries', () => {
    const output = stringifyInlineContent(
      [
        { type: 'text', ref: 'left', value: 'before ' },
        {
          type: 'emphasis',
          ref: 'first',
          children: [{ type: 'text', value: 'one' }],
        },
        {
          type: 'badge',
          kind: 'custom',
          form: 'inline',
          children: [
            {
              type: 'emphasis',
              ref: 'second',
              children: [{ type: 'text', value: 'two' }],
            },
          ],
        },
        { type: 'text', ref: 'right', value: ' after' },
      ],
      { includes: [] },
    );

    expect(normalize(parse(output, { profile: 'commonmark' }).json())).toEqual(
      normalize(
        parse('before *one*_two_ after', { profile: 'commonmark' }).json(),
      ),
    );
  });

  it.each(['all', 'auto', 'none'] as const)(
    'should unwrap nested application blocks under %s while removing front matter and retaining the AST',
    (closingMarkers) => {
      const ast: MdcxRoot<string> = {
        type: 'page',
        kind: 'notion',
        form: 'document',
        ref: 'page',
        attributes: { title: 'Report', published: false },
        children: [
          {
            type: 'callout',
            kind: 'notion',
            form: 'block',
            ref: 'outer',
            children: [
              {
                type: 'blockquote',
                ref: 'quote',
                children: [
                  {
                    type: 'paragraph',
                    ref: 'paragraph',
                    children: [
                      {
                        type: 'badge',
                        kind: 'custom',
                        form: 'inline',
                        ref: 'badge',
                        children: [
                          {
                            type: 'strong',
                            ref: 'bold',
                            children: [{ type: 'text', value: 'Notice' }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };
      const before = structuredClone(ast);

      const output = stringify(ast, { includes: [], closingMarkers });
      const reparsed = parse(output).json();

      expect(output).toContain('> **Notice**');
      expect(output).not.toMatch(/::|;;|#outer|#bold|:custom:badge/u);
      expect(reparsed).toMatchObject({
        type: 'root',
      });
      expect(ast).toEqual(before);
    },
  );

  it('should retain ordinary links, images and strikethrough in inline application wrappers', () => {
    const output = stringifyInlineContent(
      [
        {
          type: 'badge',
          kind: 'custom',
          form: 'inline',
          children: [
            {
              type: 'link',
              ref: 'link',
              url: '/guide',
              title: 'Guide',
              children: [
                { type: 'strong', children: [{ type: 'text', value: 'Read' }] },
              ],
            },
            { type: 'text', value: ' ' },
            { type: 'image', ref: 'image', url: '/image.png', alt: 'Photo' },
            { type: 'text', value: ' ' },
            {
              type: 'delete',
              ref: 'removed',
              children: [{ type: 'text', value: 'old' }],
            },
          ],
        },
      ],
      { includes: [] },
    );

    expect(normalize(parse(output).json())).toEqual(
      normalize(
        parse('[**Read**](/guide "Guide") ![Photo](/image.png) ~~old~~').json(),
      ),
    );
    expect(output).not.toMatch(/:custom:badge|#link|#image|#removed/u);
  });

  it.each([
    '*a*_b_',
    '**a**__b__',
    '**_a_**',
    '*__a__*',
    '**_a_ b**',
    '**b _a_**',
    'é*a*_b_*c*漢',
  ])(
    'should preserve adjacent and nested formatting after omitting metadata in %j',
    (source) => {
      const ast = parse(source, { profile: 'commonmark' }).json();
      const annotated: MdcxRoot<string> = {
        ...ast,
        children: ast.children.map((node) => ({ ...node, ref: 'paragraph' })),
      };

      const output = stringify(annotated, { includes: [] });

      expect(normalize(parse(output).json())).toEqual(normalize(ast));
    },
  );

  it('should retain literal annotation syntax in code and escape annotated text', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'code',
          ref: 'code',
          lang: 'mdcx',
          value: ':: custom:box\n;;\n:custom:badge[x]',
        },
        {
          type: 'paragraph',
          children: [
            { type: 'inlineCode', ref: 'inline', value: ';; :custom:badge[x]' },
            { type: 'text', ref: 'text', value: ' *literal* [label]' },
          ],
        },
      ],
    };

    const output = stringify(ast, { includes: [] });

    expect(output).toContain(
      '```mdcx\n:: custom:box\n;;\n:custom:badge[x]\n```',
    );
    expect(parse(output).json()).toMatchObject({
      children: [
        { type: 'code', value: ':: custom:box\n;;\n:custom:badge[x]' },
        {
          type: 'paragraph',
          children: [
            { type: 'inlineCode', value: ';; :custom:badge[x]' },
            { type: 'text', value: ' *literal* [label]' },
          ],
        },
      ],
    });
    expect(output).not.toMatch(/#code|#inline|#text/u);
  });

  it('should omit empty application wrappers and empty annotated inline content', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        { type: 'box', kind: 'custom', form: 'block', children: [] },
        { type: 'paragraph', kind: 'custom', form: 'block', children: [] },
        {
          type: 'paragraph',
          children: [
            { type: 'strong', kind: 'custom', form: 'inline', children: [] },
            { type: 'badge', kind: 'custom', form: 'inline', children: [] },
            { type: 'text', ref: 'empty', value: '' },
            { type: 'html', ref: 'html', value: '<span>' },
            { type: 'text', value: 'visible' },
            { type: 'html', value: '</span>' },
          ],
        },
      ],
    };

    const output = stringify(ast, { includes: [] });

    expect(output.trimEnd()).toBe('<span>visible</span>');
  });

  it('should omit list item, table row and cell metadata while retaining their Markdown structure', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'list',
          ref: 'list',
          ordered: true,
          start: 3,
          spread: false,
          children: [
            {
              type: 'listItem',
              ref: 'item',
              checked: true,
              spread: false,
              children: [
                {
                  type: 'paragraph',
                  ref: 'paragraph',
                  children: [{ type: 'text', value: 'Done' }],
                },
              ],
            },
          ],
        },
        {
          type: 'table',
          ref: 'table',
          align: ['left'],
          children: [
            {
              type: 'tableRow',
              ref: 'row',
              children: [
                {
                  type: 'tableCell',
                  ref: 'cell',
                  attributes: { color: 'blue' },
                  children: [{ type: 'text', value: 'Header' }],
                },
              ],
            },
            {
              type: 'tableRow',
              children: [
                {
                  type: 'tableCell',
                  children: [{ type: 'inlineCode', ref: 'code', value: 'a|b' }],
                },
              ],
            },
          ],
        },
      ],
    };

    const output = stringify(ast, { includes: [] });

    expect(output).toContain('3. [x] Done');
    expect(output).toContain('| Header |\n| :--- |\n| `a\\|b` |');
    expect(output).not.toMatch(/::|;;|#item|#row|#cell|#code/u);
  });

  it('should preserve references by default and when explicitly included', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          ref: 'paragraph',
          children: [{ type: 'text', value: 'Text' }],
        },
      ],
    };

    expect(
      stringify(ast, {
        includes: ['meta', 'reference', 'attributes', 'closing'],
      }),
    ).toBe(stringify(ast));
    expect(stringify(ast)).toContain('#paragraph');
  });

  it.each([null, 0, 'true', {}, ['unknown']])(
    'should reject invalid inclusion options: %j',
    (includes) => {
      const options = { includes };

      expect(() =>
        Reflect.apply(stringify, undefined, [
          { type: 'root', children: [] },
          options,
        ]),
      ).toThrow();
    },
  );

  it('should retain strict CommonMark rejection when annotation inclusion filtering is enabled', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          ref: 'paragraph',
          children: [{ type: 'text', value: 'Text' }],
        },
      ],
    };

    expect(() =>
      stringify(ast, { profile: 'commonmark', includes: [] }),
    ).toThrow();
    expect(
      stringify(parse('**Text**', { profile: 'commonmark' }), {
        profile: 'commonmark',
        includes: [],
      }),
    ).toBe('**Text**');
  });
});
