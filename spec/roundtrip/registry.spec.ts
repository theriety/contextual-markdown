import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { isMarkdownShape, normalize } from '#tree';

import type { MdcxRoot } from '#types';

describe('registry semantic compositions', () => {
  it('should preserve a CommonMark ordered list with an omitted default start', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'list',
          ordered: true,
          children: [
            {
              type: 'listItem',
              children: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'First' }],
                },
              ],
            },
          ],
        },
      ],
    };
    const source = stringify(ast, { profile: 'commonmark' });
    expect(source).toBe('1. First');
    expect(normalize(parse(source, { profile: 'commonmark' }).json())).toEqual(
      normalize(ast),
    );
  });

  it('should preserve a parsed layout column with multiple paragraphs lists and fenced code', () => {
    const ast = parse(
      [
        ':: custom:layout#layout',
        '  :: custom:column {ratio: 2}#column',
        '    First paragraph.',
        '',
        '    Second paragraph.',
        '',
        '    - Parent',
        '      - Child',
        '',
        '    ```js title=before',
        '    literal',
        '    ```',
        '  ;; #column',
        ';; #layout',
      ].join('\n'),
    ).json();
    assertCycle(ast);
  });

  it('should serialize semantic edits to parsed code information table alignment and column ratio', () => {
    const ast = parse(
      '```js title=before\nbody\n```\n\n| A |\n| --- |\n\n:: custom:column {ratio: 1}\n;;',
    ).json();

    for (const node of ast.children) {
      if (isMarkdownShape(node) && node.type === 'code') {
        node.lang = 'ts';
        node.meta = 'title=after';
      }

      if (isMarkdownShape(node) && node.type === 'table') {
        node.align = ['right'];
      }

      if (node.type === 'column') {
        node.attributes = { ratio: 3 };
      }
    }

    assertCycle(ast);
  });

  it('should preserve inline identity and attributes nested under strong with opaque code', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'strong',
              children: [
                {
                  type: 'status',
                  kind: 'custom',
                  form: 'inline',
                  ref: 'ready',
                  attributes: { ok: true },
                  children: [{ type: 'text', value: 'Ready' }],
                },
                { type: 'inlineCode', value: '**opaque**' },
              ],
            },
          ],
        },
      ],
    };
    assertCycle(ast);
  });

  it.each(['all', 'auto', 'none'] as const)(
    'should emit exact empty-container markers under %s',
    (closingMarkers) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'note',
            kind: 'custom',
            form: 'block',
            ref: 'named',
            children: [],
          },
          { type: 'blockquote', ref: 'quote', children: [] },
          {
            type: 'list',
            ref: 'list',
            children: [{ type: 'listItem', ref: 'item', children: [] }],
          },
        ],
      };
      const source = stringify(ast, {
        closingMarkers,
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });
      const closures = source
        .split('\n')
        .map((line) => line.trimStart())
        .filter((line) => line.startsWith(';;'));
      expect(closures).toEqual(
        closingMarkers === 'all'
          ? [';; #named', ';; #quote', ';; #item', ';; #list']
          : [],
      );
      expect(normalize(parse(source).json())).toEqual(normalize(ast));
      expect(
        stringify(parse(source), {
          closingMarkers,
          includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        }),
      ).toBe(source);
    },
  );

  it('should preserve leading and trailing code newlines with colliding fence and information', () => {
    assertCycle({
      type: 'root',
      children: [
        {
          type: 'code',
          lang: 'js',
          meta: 'title="demo"',
          value: '\n```\nbody\n\n',
        },
      ],
    });
  });

  it('should preserve all alignments with empty and unequal textual cell widths', () => {
    assertCycle({
      type: 'root',
      children: [
        {
          type: 'table',
          align: [null, 'left', 'right', 'center'],
          children: [
            {
              type: 'tableRow',
              children: ['', 'L', 'R', 'C'].map((value) => ({
                type: 'tableCell',
                children: value ? [{ type: 'text', value }] : [],
              })),
            },
            {
              type: 'tableRow',
              children: ['longer content', '', 'x', 'centered'].map(
                (value) => ({
                  type: 'tableCell',
                  children: value ? [{ type: 'text', value }] : [],
                }),
              ),
            },
          ],
        },
      ],
    });
  });

  it('should pad missing GFM body cells and ignore excess source cells', () => {
    const ast = parse(
      '| A | B |\n| --- | --- |\n| one |\n| two | three | excess |',
    ).json();
    expect(normalize(ast)).toEqual(
      normalize({
        type: 'root',
        children: [
          {
            type: 'table',
            align: [null, null],
            children: [
              {
                type: 'tableRow',
                children: ['A', 'B'].map((value) => ({
                  type: 'tableCell',
                  children: [{ type: 'text', value }],
                })),
              },
              {
                type: 'tableRow',
                children: [
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'one' }],
                  },
                  { type: 'tableCell', children: [] },
                ],
              },
              {
                type: 'tableRow',
                children: ['two', 'three'].map((value) => ({
                  type: 'tableCell',
                  children: [{ type: 'text', value }],
                })),
              },
            ],
          },
        ],
      }),
    );
  });

  it('should preserve ratio and historical-looking attribute names as independent data', () => {
    assertCycle({
      type: 'root',
      children: [
        {
          type: 'column',
          kind: 'custom',
          form: 'block',
          attributes: { ratio: 2, width_ratio: 3, label: 'separate' },
          children: [],
        },
      ],
    });
  });

  it('should reject an unsafe numeric attribute while preserving its quoted digits', () => {
    expect(() => parse(':metric[]{value: 9007199254740992}')).toThrow();
    const ast = parse(':metric[]{value: "9007199254740992"}').json();
    expect(normalize(ast)).toEqual(
      normalize({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'metric',
                kind: 'custom',
                form: 'inline',
                attributes: { value: '9007199254740992' },
                children: [],
              },
            ],
          },
        ],
      }),
    );
    assertCycle(ast);
  });
});

function assertCycle(ast: MdcxRoot<string>): void {
  const source = stringify(ast, {
    includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
  });
  expect(normalize(parse(source).json())).toEqual(normalize(ast));
  expect(
    stringify(parse(source), {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    }),
  ).toBe(source);
}
