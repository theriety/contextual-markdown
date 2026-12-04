import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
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
