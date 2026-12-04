import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

describe('fn:parse', () => {
  describe('original UTF-16 positions [AUD-A02]', () => {
    it('should locate invalid YAML after a Unicode prefix in original coordinates', () => {
      const source = 'intro\r\n\r\n💡 :note[x]{a: 1, a: 2}';
      const offset = source.lastIndexOf('a:');
      const lineStart = source.lastIndexOf('\n') + 1;

      expect(() => parse(source)).toThrow(
        expect.objectContaining({
          code: 'MDCX_ANNOTATION_INVALID',
          position: { line: 3, column: offset - lineStart + 1, offset },
        }),
      );
    });

    it('should map table cell syntax inside a layout column to its original bytes [R26]', () => {
      const source =
        '💡\r\n\r\n:: notion:layout\r\n  :: notion:column\r\n    | H |\r\n    | --- |\r\n    | **💡é** |\r\n  ;;\r\n;;';
      const start = source.indexOf('**');

      expect(parse(source).json()).toMatchObject({
        children: [
          { type: 'paragraph' },
          {
            type: 'layout',
            children: [
              {
                type: 'column',
                children: [
                  {
                    type: 'table',
                    children: [
                      { type: 'tableRow' },
                      {
                        children: [
                          {
                            children: [
                              {
                                type: 'strong',
                                range: {
                                  start: { line: 7, column: 7, offset: start },
                                  end: {
                                    line: 7,
                                    column: 15,
                                    offset: start + '**💡é**'.length,
                                  },
                                },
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
          },
        ],
      });
    });

    it('should map fenced code through quote and list prefixes after astral text [R26]', () => {
      const source = '💡\r\n\r\n> - ```js\r\n>   literal\r\n>   ```';
      const start = source.indexOf('```');

      expect(parse(source).json()).toMatchObject({
        children: [
          { type: 'paragraph' },
          {
            type: 'blockquote',
            children: [
              {
                type: 'list',
                children: [
                  {
                    type: 'listItem',
                    children: [
                      {
                        type: 'code',
                        value: 'literal',
                        lang: 'js',
                        range: {
                          start: { line: 3, column: 5, offset: start },
                          end: { line: 5, column: 8, offset: source.length },
                        },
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

    it.each(['\n', '\r\n', '\r'])(
      'should map emphasis after lazy quote continuation with %j [R25]',
      (newline) => {
        const source = `> first${newline}second **bold**`;
        const start = source.indexOf('**');
        expect(parse(source).json()).toMatchObject({
          children: [
            {
              children: [
                {
                  children: [
                    { value: 'first\nsecond ' },
                    {
                      type: 'strong',
                      range: {
                        start: { line: 2, column: 8, offset: start },
                        end: { line: 2, column: 16, offset: source.length },
                      },
                    },
                  ],
                },
              ],
            },
          ],
        });
      },
    );

    it.each(['\n', '\r\n', '\r'])(
      'should span a complete fenced block with %j endings',
      (newline) => {
        const source = ['```js', '💡é\t', '```'].join(newline);
        expect(parse(source).json()).toMatchObject({
          children: [
            {
              type: 'code',
              value: '💡é\t',
              range: {
                start: { line: 1, column: 1, offset: 0 },
                end: { line: 3, column: 4, offset: source.length },
              },
            },
          ],
        });
      },
    );

    it('should map nested content after quote and MDCX prefixes', () => {
      const source = '> :: note\r\n>   💡é\r\n> ;;';
      expect(parse(source).json()).toMatchObject({
        children: [
          {
            type: 'blockquote',
            children: [
              {
                type: 'note',
                children: [
                  {
                    children: [
                      {
                        type: 'text',
                        value: '💡é',
                        range: {
                          start: { line: 2, column: 5, offset: 15 },
                          end: { line: 2, column: 9, offset: 19 },
                        },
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

    it('should retain encoded source extent for decoded escape and entity text', () => {
      const source = String.raw`\* &amp;`;
      expect(parse(source).json()).toMatchObject({
        children: [
          {
            children: [
              {
                type: 'text',
                value: '* &',
                range: {
                  start: { line: 1, column: 1, offset: 0 },
                  end: { line: 1, column: 9, offset: 8 },
                },
              },
            ],
          },
        ],
      });
    });
  });
  it.each([
    ':: common:item#i\n- x\n;; #i',
    '> :: common:item#i\r\n> - x\r\n> ;; #i',
  ])(
    'should include the consumed item closer in original source extent %j [CORR-P2-202]',
    (source) => {
      const root = parse(source).json();
      const container = root.children.at(0);
      const list =
        container?.type === 'blockquote' && 'children' in container
          ? container.children.at(0)
          : container;
      const item = list && 'children' in list ? list.children.at(0) : undefined;
      const start = source.indexOf('::');

      expect(item).toMatchObject({
        type: 'listItem',
        ref: 'i',
        range: { start: { offset: start }, end: { offset: source.length } },
      });
      expect(
        source.slice(item?.range?.start.offset, item?.range?.end.offset),
      ).toBe(source.slice(start));
    },
  );
});
