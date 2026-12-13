import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { stringify } from '#stringify';
import { normalize } from '#tree';

const header = '| A | B |\n| --- | --- |\n';

const headerRow = {
  type: 'tableRow',
  children: [
    { type: 'tableCell', children: [{ type: 'text', value: 'A' }] },
    { type: 'tableCell', children: [{ type: 'text', value: 'B' }] },
  ],
};

describe('table rows', () => {
  it('should read a row body on the line after its annotation up to an inline closer', () => {
    const tree = parse(`${header}:: common: #row\n| x | y | ;; #row`).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'table',
          align: [null, null],
          children: [
            headerRow,
            {
              type: 'tableRow',
              ref: 'row',
              children: [
                { type: 'tableCell', children: [{ type: 'text', value: 'x' }] },
                { type: 'tableCell', children: [{ type: 'text', value: 'y' }] },
              ],
            },
          ],
        },
      ],
    });
  });

  it.each([
    [':: notion: #r | x | y | ;;', { kind: 'notion', form: 'block' }],
    [':: common:paragraph #r | x | y | ;;', {}],
  ])(
    'should end the table at an annotation that does not select a row: %j',
    (row, envelope) => {
      const tree = parse(`${header}${row}`).json();

      expect(normalize(tree)).toEqual({
        type: 'root',
        children: [
          { type: 'table', align: [null, null], children: [headerRow] },
          {
            type: 'paragraph',
            ...envelope,
            ref: 'r',
            children: [{ type: 'text', value: '| x | y |' }],
          },
        ],
      });
    },
  );

  it('should pad a short row with empty cells and read centered alignment', () => {
    const tree = parse('| A | B |\n| :-: | --- |\n| x |').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'table',
          align: ['center', null],
          children: [
            headerRow,
            {
              type: 'tableRow',
              children: [
                { type: 'tableCell', children: [{ type: 'text', value: 'x' }] },
                { type: 'tableCell', children: [] },
              ],
            },
          ],
        },
      ],
    });
  });
});

describe('native row and cell type selectors', () => {
  it('should annotate a one-line row with a non-common namespace', () => {
    const tree = parse(`${header}:: notion:row #row | x | y | ;;`).json();

    expect(tree).toMatchObject({
      children: [
        {
          type: 'table',
          children: [
            headerRow,
            { type: 'tableRow', kind: 'notion', form: 'block', ref: 'row' },
          ],
        },
      ],
    });
  });

  it('should annotate an own-line row with a non-common namespace', () => {
    const tree = parse(`${header}:: notion:row #row\n| x | y |`).json();

    expect(tree).toMatchObject({
      children: [
        {
          type: 'table',
          children: [
            headerRow,
            { type: 'tableRow', kind: 'notion', ref: 'row' },
          ],
        },
      ],
    });
  });

  it('should annotate a row through a bare row selector', () => {
    const tree = parse(`${header}:: row #row | x | y | ;;`).json();

    expect(normalize(tree)).toMatchObject({
      children: [
        {
          type: 'table',
          children: [headerRow, { type: 'tableRow', ref: 'row' }],
        },
      ],
    });
  });

  it('should reparse a stringified namespaced row to the same tree', () => {
    const tree = parse(`${header}:: notion:row #row | x | y | ;;`);
    const output = stringify(tree, {
      includes: ['meta', 'reference', 'attributes', 'closing', 'type'],
    });

    expect(normalize(parse(output).json())).toEqual(normalize(tree.json()));
  });

  it.each([
    `${header}:: notion:item #row | x | y | ;;`,
    `${header}:: notion:item #row | x | y |`,
    `${header}:: item #row\n| x | y |`,
  ])('should reject an item selector on a table row: %j', (source) => {
    expect(() => parse(source)).toThrow(
      expect.objectContaining({
        code: 'MDCX_AST_INVALID',
        message: expect.stringContaining(
          'Expected listItem target, found tableRow.',
        ),
      }),
    );
  });

  it('should write native row and cell types when types are included', () => {
    const tree = parse(
      `${header}:: notion:row #row | :: notion:cell #c x | y |`,
    );

    expect(
      stringify(tree, {
        includes: ['meta', 'reference', 'attributes', 'closing', 'type'],
      }),
    ).toContain(
      ':: notion:row #row\n| :: notion:cell #c x | :: common:cell y |',
    );
  });

  it('should reject an item selector on a table cell', () => {
    expect(() => parse(`${header}| :: item #c x ;; | y |`)).toThrow(
      expect.objectContaining({
        code: 'MDCX_AST_INVALID',
        message: expect.stringContaining(
          'Expected listItem target, found tableCell.',
        ),
      }),
    );
  });

  it('should annotate the header row of an indented table under a row selector', () => {
    const tree = parse(':: row #r\n  | a |\n  | --- |').json();

    expect(normalize(tree)).toMatchObject({
      children: [
        {
          type: 'table',
          children: [{ type: 'tableRow', ref: 'r' }],
        },
      ],
    });
  });

  it('should annotate an indented table row inside an application table', () => {
    const tree = parse(
      ':: notion:table #t\n  :: notion:row #r\n    | a |\n    | --- |',
    ).json();

    expect(tree).toMatchObject({
      children: [
        {
          type: 'table',
          kind: 'notion',
          ref: 't',
          children: [
            {
              type: 'table',
              children: [{ type: 'tableRow', kind: 'notion', ref: 'r' }],
            },
          ],
        },
      ],
    });
  });

  it.each([
    [':: item #i\n  | a |\n  | --- |', 'listItem'],
    [':: notion:cell #c\n  | a |\n  | --- |', 'tableCell'],
  ])(
    'should reject a non-row selector over an indented table: %j',
    (source, expected) => {
      expect(() => parse(source)).toThrow(
        expect.objectContaining({
          code: 'MDCX_AST_INVALID',
          message: expect.stringContaining(
            `Expected ${expected} target, found tableRow.`,
          ),
        }),
      );
    },
  );

  it('should annotate a cell with a non-common namespace', () => {
    const tree = parse(`${header}| :: notion:cell #c x ;; | y |`).json();

    expect(tree).toMatchObject({
      children: [
        {
          type: 'table',
          children: [
            headerRow,
            {
              children: [{ type: 'tableCell', kind: 'notion', ref: 'c' }, {}],
            },
          ],
        },
      ],
    });
  });
});
