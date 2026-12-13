import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { parse } from '#parse';
import { search } from '#search';
import { stringify } from '#stringify';

import type { Mdcx } from '#mdcx';

import type { SearchOptions } from '#searcher/types';
import type { NodeQuery } from '#selector/types';
import type { StringifyOptions } from '#stringifier/types';

import type { JsonValue, MdcxNode, MdcxRoot } from '#types';

/** a node as plain data, for comparing with results */
type Plain = Record<string, unknown>;

/** options that write a hits document in its readable form */
const readable: StringifyOptions = {
  includes: ['meta', 'type', 'reference', 'attributes'],
  defaultNodeKind: 'common',
};

const board = parse(
  readFileSync(
    new URL('selector/fixtures/board.mdcx', import.meta.url),
    'utf8',
  ),
);
const journal = parse(
  [
    ':: state:entry {at: 1} #J1',
    '  Started [T1](state.mdcx#T1).',
    '',
    ':: state:entry {at: 2} #J2',
    '  The lease was renewed.',
    '',
  ].join('\n'),
);

/**
 * builds a text node
 * @param value characters the node holds
 * @returns a plain text node
 */
function text(value: string): Plain {
  return { type: 'text', value };
}

/**
 * builds a mark around matched content
 * @param attributes term and position
 * @param children matched content
 * @returns an `mdcx:mark` inline node
 */
function mark(
  attributes: Record<string, JsonValue>,
  ...children: Plain[]
): Plain {
  return { type: 'mark', kind: 'mdcx', form: 'inline', attributes, children };
}

/**
 * builds a hit block
 * @param attributes where the hit points
 * @param children copied content
 * @returns an `mdcx:hit` block
 */
function hit(
  attributes: Record<string, JsonValue>,
  ...children: Plain[]
): Plain {
  return { type: 'hit', kind: 'mdcx', form: 'block', attributes, children };
}

/**
 * lists the refs a node and its descendants carry
 * @param node node to read
 * @returns the refs in document order
 */
function listRefs(node: MdcxNode<string>): string[] {
  return [
    ...(node.ref === undefined ? [] : [node.ref]),
    ...('children' in node
      ? node.children.flatMap((child) => listRefs(child as MdcxNode<string>))
      : []),
  ];
}

/**
 * reads the hits of a result
 * @param result search result
 * @returns its hit blocks
 */
function hitsOf(result: Mdcx<string>): Array<MdcxNode<string>> {
  return result.json().children;
}

describe('fn:search', () => {
  describe('result document', () => {
    it('should write one hit per block holding the text, marking each occurrence', () => {
      expect(
        search(board, { text: 'lease', within: { ref: 'T1' } }).json(),
      ).toEqual({
        type: 'hits',
        kind: 'mdcx',
        form: 'document',
        attributes: {
          count: 2,
          shown: 2,
          query: { text: 'lease', within: { ref: 'T1' } },
        },
        children: [
          hit(
            { line: 14, path: [2, 1], source: 'T1' },
            {
              type: 'paragraph',
              children: [
                text('The '),
                mark({ term: 0, line: 14, col: 7 }, text('lease')),
                text(' must be held before writing.'),
              ],
            },
          ),
          hit(
            { line: 16, path: [2, 2], source: 'T1' },
            {
              type: 'paragraph',
              children: [
                text('Free it after the '),
                mark(
                  { term: 0, line: 16 },
                  { type: 'inlineCode', value: 'lease' },
                ),
                text(' check passes.'),
              ],
            },
          ),
        ],
      });
    });

    it('should write a table cell as a paragraph and name its row and column', () => {
      expect(hitsOf(search(board, { text: ['renewal', 'T3'] }))).toEqual([
        hit(
          { line: 25, path: [3, 2, 1, 0], source: 'T2', cell: [1, 0] },
          {
            type: 'paragraph',
            children: [mark({ term: 1, line: 25, col: 5 }, text('T3'))],
          },
        ),
        hit(
          { line: 25, path: [3, 2, 1, 1], source: 'T2', cell: [1, 1] },
          {
            type: 'paragraph',
            children: [
              text('lease '),
              mark({ term: 0, line: 25, col: 16 }, text('renewal')),
            ],
          },
        ),
      ]);
    });

    it('should mark each piece of an occurrence that spans inline nodes', () => {
      expect(hitsOf(search(board, { text: 'on search' }))).toEqual([
        hit(
          { line: 21, path: [3, 1], source: 'T2' },
          {
            type: 'paragraph',
            children: [
              text('Builds '),
              mark({ term: 0, line: 21, col: 10 }, text('on ')),
              {
                type: 'link',
                url: '#T1',
                children: [
                  mark({ term: 0, line: 21, col: 14 }, text('search')),
                ],
              },
              text(' and '),
              {
                type: 'link',
                url: 'goal.mdcx#sc-1',
                children: [text('the goal')],
              },
              text('.'),
            ],
          },
        ),
      ]);
    });

    it('should omit the column where the source holds escapes or line breaks', () => {
      const document = parse('a \\*lease\\*\nand lease\n');

      expect(hitsOf(search(document, { text: 'lease' }))).toEqual([
        hit(
          { line: 1, path: [0], source: '/0' },
          {
            type: 'paragraph',
            children: [
              text('a *'),
              mark({ term: 0, line: 1 }, text('lease')),
              text('*\nand '),
              mark({ term: 0, line: 2 }, text('lease')),
            ],
          },
        ),
      ]);
    });

    it('should mark each side of a hard break an occurrence spans', () => {
      const document = parse('a lease\\\nheld\n');

      expect(hitsOf(search(document, { text: 'lease held' }))).toEqual([
        hit(
          { line: 1, path: [0], source: '/0' },
          {
            type: 'paragraph',
            children: [
              text('a '),
              mark({ term: 0, line: 1, col: 3 }, text('lease')),
              { type: 'break' },
              mark({ term: 0, line: 2, col: 1 }, text('held')),
            ],
          },
        ),
      ]);
    });

    it('should locate a marked code span by its line only, and not across lines', () => {
      expect(
        hitsOf(search(parse('a `x foo` c\n\na `x\nfoo` c\n'), { text: 'foo' })),
      ).toEqual([
        hit(
          { line: 1, path: [0], source: '/0' },
          {
            type: 'paragraph',
            children: [
              text('a '),
              mark(
                { term: 0, line: 1 },
                { type: 'inlineCode', value: 'x foo' },
              ),
              text(' c'),
            ],
          },
        ),
        hit(
          { line: 3, path: [1], source: '/1' },
          {
            type: 'paragraph',
            children: [
              text('a '),
              mark({ term: 0 }, { type: 'inlineCode', value: 'x foo' }),
              text(' c'),
            ],
          },
        ),
      ]);
    });

    it('should write an empty table cell as an empty hit', () => {
      const result = search(parse('| a | b |\n| - | - |\n| x |   |\n'), {
        row: 'x',
        axis: 'children',
      });

      expect(hitsOf(result).at(-1)).toEqual(
        hit({ line: 3, path: [0, 1, 1], source: '/0/1/1', cell: [1, 1] }),
      );
      expect(() => stringify(result, readable)).not.toThrow();
    });

    it('should leave a ref out of a copy when an earlier hit already wrote it', () => {
      const document = parse(
        '::note#N\n  ::note#M\n  foo :tag[x]#T\n  ;;\n;;\n',
      );
      const result = search(document, { node: ['custom:note', 'custom:tag'] });

      expect(hitsOf(result).map(listRefs)).toEqual([['N', 'M', 'T'], [], []]);
      expect(() => search(document, () => true)).not.toThrow();
    });

    it('should leave out a ref another document already wrote', () => {
      const result = search(
        [
          { uri: 'a.mdcx', document: board },
          { uri: 'b.mdcx', document: board },
        ],
        { ref: 'N1' },
      );

      expect(hitsOf(result).map(listRefs)).toEqual([['N1'], []]);
    });

    it('should copy neighbours on an axis whole, naming no attribute', () => {
      const attributesOf = (query: NodeQuery): unknown[] =>
        hitsOf(search(board, query)).map(({ attributes }) => attributes);

      expect(
        attributesOf({ where: { owner: { matches: 'bob' } }, axis: 'parent' }),
      ).toEqual([{ line: 1, path: [], source: '/' }]);
      expect(attributesOf({ refersTo: 'T1', axis: 'parent' })).toEqual([
        { line: 1, path: [], source: '/' },
        { line: 18, path: [3], source: 'T2' },
      ]);
    });

    it('should write an attribute match as its marked value under the attribute name', () => {
      expect(
        hitsOf(
          search(board, {
            node: 'state:task',
            where: { owner: { matches: 'bob' } },
          }),
        ),
      ).toEqual([
        hit(
          { line: 11, path: [2], source: 'T1', field: 'owner' },
          {
            type: 'paragraph',
            children: [mark({ term: 0 }, text('Bob')), text(' Smith')],
          },
        ),
      ]);
    });

    it('should write a reference held in an attribute as an empty hit naming the attribute', () => {
      expect(hitsOf(search(board, { refersTo: 'T1' }))).toEqual([
        hit({ line: 1, path: [], source: '/', field: 'currentTask' }),
        hit({ line: 18, path: [3], source: 'T2', field: 'dependsOn' }),
        hit(
          { line: 21, path: [3, 1], source: 'T2' },
          {
            type: 'paragraph',
            children: [
              text('Builds on '),
              { type: 'link', url: '#T1', children: [text('search')] },
              text(' and '),
              {
                type: 'link',
                url: 'goal.mdcx#sc-1',
                children: [text('the goal')],
              },
              text('.'),
            ],
          },
        ),
      ]);
    });

    it('should copy a matched block whole, without source positions', () => {
      expect(hitsOf(search(board, { ref: 'N1' }))).toEqual([
        hit(
          { line: 27, path: [4], source: 'N1' },
          {
            type: 'note',
            kind: 'state',
            form: 'block',
            ref: 'N1',
            attributes: { topic: 'Release', evidence: ['#T2'], color: '#fff' },
            children: [
              { type: 'paragraph', children: [text('Releases are weekly.')] },
            ],
          },
        ),
      ]);
    });

    it('should mark the text anywhere in a copied block', () => {
      expect(
        stringify(search(board, { text: 'weekly', axis: 'parent' }), readable),
      ).toContain(
        'Releases are :mdcx:mark[weekly]{ col: 16, line: 28, term: 0 }.',
      );
    });

    it('should mark only text blocks holding an occurrence in a copied block', () => {
      const document = parse('> a ![i](u) lease\n>\n> other\n>\n> ***\n');

      expect(
        hitsOf(search(document, { text: 'lease', axis: 'parent' })),
      ).toEqual([
        hit(
          { line: 1, path: [0], source: '/0' },
          {
            type: 'blockquote',
            children: [
              {
                type: 'paragraph',
                children: [
                  text('a '),
                  { type: 'image', url: 'u', alt: 'i' },
                  text(' '),
                  mark({ term: 0, line: 1, col: 13 }, text('lease')),
                ],
              },
              { type: 'paragraph', children: [text('other')] },
              { type: 'thematicBreak' },
            ],
          },
        ),
      ]);
    });

    it('should mark the earlier pattern where patterns overlap', () => {
      const document = parse('a lease\n');

      expect(
        hitsOf(search(document, { text: ['lea', 'lease', 'ease'] })),
      ).toEqual([
        hit(
          { line: 1, path: [0], source: '/0' },
          {
            type: 'paragraph',
            children: [
              text('a '),
              mark({ term: 0, line: 1, col: 3 }, text('lea')),
              text('se'),
            ],
          },
        ),
      ]);
    });

    it('should wrap a list item in its list and a table row in its table', () => {
      const document = parse('1. a\n2. b\n\n| x |\n| - |\n| y |\n');

      expect(hitsOf(search(document, { text: 'b', axis: 'parent' }))).toEqual([
        hit(
          { line: 2, path: [0, 1], source: '/0/1' },
          {
            type: 'list',
            ordered: true,
            start: 1,
            spread: false,
            children: [
              {
                type: 'listItem',
                spread: false,
                children: [
                  {
                    type: 'paragraph',
                    children: [mark({ term: 0, line: 2, col: 4 }, text('b'))],
                  },
                ],
              },
            ],
          },
        ),
      ]);
      expect(hitsOf(search(document, { row: 'y' }))).toEqual([
        hit(
          { line: 6, path: [1, 1], source: '/1/1' },
          {
            type: 'table',
            align: [null],
            children: [
              {
                type: 'tableRow',
                children: [{ type: 'tableCell', children: [text('y')] }],
              },
            ],
          },
        ),
      ]);
    });

    it('should write one hit for the block holding matched inline nodes, sourced from that block', () => {
      const document = parse(
        'Ask :notion:person[Alice]{role: lead}#alice and :notion:person[Bob]{role: lead}#bob.\n',
      );

      expect(
        hitsOf(search(document, { node: 'notion:person' })).map(
          ({ attributes }) => attributes,
        ),
      ).toEqual([{ line: 1, path: [0], source: '/0' }]);
    });

    it('should source a hit from a ref above its block, not from a node inside it', () => {
      const document = parse('::note#N\nfoo :tag[x]#T bar :tag[y]\n;;\n');

      expect(
        hitsOf(search(document, { node: 'custom:tag' })).map(
          ({ attributes }) => attributes,
        ),
      ).toEqual([{ line: 2, path: [0, 0], source: 'N' }]);
    });

    it('should omit line and column for a tree built without positions', () => {
      const root: MdcxRoot<string> = {
        type: 'root',
        children: [
          { type: 'paragraph', children: [{ type: 'text', value: 'a lease' }] },
        ],
      };

      expect(hitsOf(search(root, { text: 'lease' }))).toEqual([
        hit(
          { path: [0], source: '/0' },
          {
            type: 'paragraph',
            children: [text('a '), mark({ term: 0 }, text('lease'))],
          },
        ),
      ]);
    });

    it('should write the query with patterns as text and without functions', () => {
      const result = search(board, {
        text: [/LEASE/i, 'held'],
        where: { owner: (value) => value === undefined },
      });

      expect(result.json().attributes).toEqual({
        count: 4,
        shown: 4,
        query: { text: ['/LEASE/i', 'held'], where: {} },
      });
    });

    it('should read cleanly once stringified', () => {
      expect(stringify(search(board, { text: 'weekly' }), readable)).toBe(
        [
          '---',
          '{ kind: mdcx, type: hits, count: 1, query: { text: weekly }, shown: 1 }',
          '---',
          '',
          ':: mdcx:hit { line: 28, path: [ 4, 0 ], source: N1 }',
          '  Releases are :mdcx:mark[weekly]{ col: 16, line: 28, term: 0 }.',
        ].join('\n'),
      );
    });
  });

  describe('predicate', () => {
    it('should ask the predicate about every node with its references', () => {
      const predicate = vi.fn(
        ({ references }: { references: readonly unknown[] }) =>
          references.length > 1,
      );
      const result = search(board, predicate);

      expect(result.json().attributes).toEqual({ count: 2, shown: 2 });
      expect(hitsOf(result).map(({ attributes }) => attributes)).toEqual([
        { line: 18, path: [3], source: 'T2' },
        { line: 21, path: [3, 1], source: 'T2' },
      ]);
      expect(predicate).toHaveBeenCalledTimes(39);
    });

    it('should write a matched root as an empty hit', () => {
      expect(hitsOf(search(board, ({ path }) => path.length === 0))).toEqual([
        hit({ line: 1, path: [], source: '/' }),
      ]);
    });
  });

  describe('documents', () => {
    it('should search several documents in order and name each hit document', () => {
      const result = search(
        [
          { uri: 'state.mdcx', document: board },
          { uri: 'journal.mdcx', document: journal },
        ],
        { text: { pattern: 'lease', wholeWord: true } },
      );

      expect(hitsOf(result).map(({ attributes }) => attributes)).toEqual([
        { document: 'state.mdcx', line: 14, path: [2, 1], source: 'T1' },
        { document: 'state.mdcx', line: 16, path: [2, 2], source: 'T1' },
        {
          document: 'state.mdcx',
          line: 25,
          path: [3, 2, 1, 1],
          source: 'T2',
          cell: [1, 1],
        },
        { document: 'journal.mdcx', line: 5, path: [1, 0], source: 'J2' },
      ]);
    });

    it('should name the document of every hit', () => {
      const result = search(
        [
          { uri: 'state.mdcx', document: board },
          { uri: 'journal.mdcx', document: journal.json() },
        ],
        { refersTo: 'T1', node: 'common:paragraph' },
      );

      expect(hitsOf(result).map(({ attributes }) => attributes)).toEqual([
        { document: 'state.mdcx', line: 21, path: [3, 1], source: 'T2' },
        { document: 'journal.mdcx', line: 2, path: [0, 0], source: 'J1' },
      ]);
    });
  });

  describe('options', () => {
    it('should count every hit but write only up to the limit', () => {
      const result = search(board, { text: 'lease' }, { limit: 1 });

      expect(result.json().attributes).toMatchObject({ count: 4, shown: 1 });
      expect(hitsOf(result)).toHaveLength(1);
    });

    it('should count without writing at a limit of zero', () => {
      expect(
        search(board, { text: 'lease' }, { limit: 0 }).json(),
      ).toMatchObject({
        attributes: { count: 4, shown: 0 },
        children: [],
      });
    });

    it('should start after the node a cursor names, skipping the rest of it', () => {
      const result = search(board, { text: 'lease' }, { cursor: 'T1' });

      expect(result.json().attributes).toMatchObject({ count: 2, shown: 2 });
      expect(hitsOf(result).map(({ attributes }) => attributes?.path)).toEqual([
        [3, 2, 1, 1],
        [4, 0],
      ]);
    });

    it('should continue into later documents after a cursor naming a document', () => {
      const documents = [
        { uri: 'state.mdcx', document: board },
        { uri: 'journal.mdcx', document: journal },
      ];

      expect(
        hitsOf(search(documents, { text: 'lease' }, { cursor: 'N1' })).map(
          ({ attributes }) => attributes?.document,
        ),
      ).toEqual(['journal.mdcx']);
      expect(
        hitsOf(
          search(documents, { text: 'lease' }, { cursor: 'journal.mdcx#J1' }),
        ).map(({ attributes }) => attributes?.source),
      ).toEqual(['J2']);
    });

    it.each<{ shape: string; options: unknown; error: ErrorConstructor }>([
      { shape: 'a negative limit', options: { limit: -1 }, error: RangeError },
      {
        shape: 'a fractional limit',
        options: { limit: 1.5 },
        error: RangeError,
      },
      {
        shape: 'a non-numeric limit',
        options: { limit: '1' },
        error: TypeError,
      },
      {
        shape: 'a non-string cursor',
        options: { cursor: 1 },
        error: TypeError,
      },
      {
        shape: 'a cursor naming no node',
        options: { cursor: 'T9' },
        error: RangeError,
      },
      {
        shape: 'a cursor naming no document',
        options: { cursor: 'x.mdcx#T1' },
        error: RangeError,
      },
      { shape: 'an unknown option', options: { offset: 1 }, error: TypeError },
      { shape: 'options that are not an object', options: 1, error: TypeError },
    ])('should reject $shape', ({ options, error }) => {
      expect(() =>
        search(board, { text: 'lease' }, options as SearchOptions),
      ).toThrow(error);
    });
  });

  describe('positions', () => {
    it('should name a hit with no ref at or above it by its position', () => {
      expect(
        hitsOf(search(parse('a\n\n- b\n'), { text: 'b' })).map(
          ({ attributes }) => attributes,
        ),
      ).toEqual([{ line: 3, path: [1, 0, 0], source: '/1/0/0' }]);
      expect(
        hitsOf(search(board, ({ path }) => path.length === 0)).map(
          ({ attributes }) => attributes,
        ),
      ).toEqual([{ line: 1, path: [], source: '/' }]);
    });

    it.each<{ cursor: string; paths: number[][] }>([
      {
        cursor: '/2/1',
        paths: [
          [2, 2],
          [3, 2, 1, 1],
          [4, 0],
        ],
      },
      {
        cursor: '#/2/1',
        paths: [
          [2, 2],
          [3, 2, 1, 1],
          [4, 0],
        ],
      },
      {
        cursor: '/2',
        paths: [
          [3, 2, 1, 1],
          [4, 0],
        ],
      },
      {
        cursor: 'T1/owner',
        paths: [
          [2, 1],
          [2, 2],
          [3, 2, 1, 1],
          [4, 0],
        ],
      },
      { cursor: '/', paths: [] },
    ])('should start after the position $cursor names', ({ cursor, paths }) => {
      expect(
        hitsOf(search(board, { text: 'lease' }, { cursor })).map(
          ({ attributes }) => attributes?.path,
        ),
      ).toEqual(paths);
    });

    it.each<{ cursor: string; fields: string[] }>([
      { cursor: 'T1/status', fields: ['owner'] },
      { cursor: '/2/status', fields: ['owner'] },
      { cursor: 'T1/owner', fields: [] },
    ])(
      'should start after the attribute hit $cursor names',
      ({ cursor, fields }) => {
        const query = {
          where: { status: { matches: 'open' }, owner: { matches: 'b' } },
        };

        expect(
          hitsOf(search(board, query)).map(
            ({ attributes }) => attributes?.field,
          ),
        ).toEqual(['status', 'owner']);
        expect(
          hitsOf(search(board, query, { cursor })).map(
            ({ attributes }) => attributes?.field,
          ),
        ).toEqual(fields);
      },
    );

    it.each(['/currentTask', '//currentTask'])(
      'should continue after the root attribute %s names',
      (cursor) => {
        expect(
          hitsOf(search(board, { refersTo: 'T1' }, { cursor })).map(
            ({ attributes }) => attributes?.path,
          ),
        ).toEqual([[3], [3, 1]]);
      },
    );

    it.each<{ cursor: string; fields: string[] }>([
      { cursor: 'N/2024', fields: ['a#b'] },
      { cursor: '/0/2024', fields: ['a#b'] },
      { cursor: 'N/a#b', fields: [] },
      { cursor: '/0/a#b', fields: [] },
      { cursor: '#/0/a#b', fields: [] },
    ])(
      'should start after the attribute $cursor names, whatever its characters',
      ({ cursor, fields }) => {
        const document = parse('::note{"a#b": y, "2024": y}#N\nfoo\n;;\n');
        const query = {
          where: { 'a#b': { matches: 'y' }, '2024': { matches: 'y' } },
        };

        expect(
          hitsOf(search(document, query)).map(
            ({ attributes }) => attributes?.field,
          ),
        ).toEqual(['2024', 'a#b']);
        expect(
          hitsOf(search(document, query, { cursor })).map(
            ({ attributes }) => attributes?.field,
          ),
        ).toEqual(fields);
      },
    );

    it.each<{ cursor: string; hits: string[] }>([
      { cursor: '/0/owner', hits: ['block'] },
      { cursor: '/0', hits: [] },
    ])(
      'should resume after $cursor when one node has a field hit and a block hit',
      ({ cursor, hits }) => {
        const document = parse(':: {owner: foo} #P\nfoo bar\n\nTail foo.\n');
        const query = { text: 'foo', where: { owner: { matches: 'foo' } } };
        const name = ({ attributes }: MdcxNode<string>): JsonValue =>
          attributes?.field ?? 'block';

        expect(hitsOf(search(document, query)).map(name)).toEqual([
          'owner',
          'block',
        ]);
        expect(hitsOf(search(document, query, { cursor })).map(name)).toEqual(
          hits,
        );
      },
    );

    it('should reject a position naming both a node and an attribute', () => {
      const document = parse('::note{"1": y}#N\n  foo\n\n  bar y\n;;\n');

      expect(() => search(document, { text: 'y' }, { cursor: '/0/1' })).toThrow(
        RangeError,
      );
    });

    it('should continue into a named document by position', () => {
      expect(
        hitsOf(
          search(
            [
              { uri: 'state.mdcx', document: board },
              { uri: 'journal.mdcx', document: journal },
            ],
            { text: 'lease' },
            { cursor: 'journal.mdcx#/0' },
          ),
        ).map(({ attributes }) => attributes?.source),
      ).toEqual(['J2']);
    });

    it.each([
      '/9',
      '/0/owner',
      '/2/9/1',
      '/2/',
      'T1/',
      'T1/topic',
      'T9/owner',
      'missing.mdcx#T1',
    ])('should reject the cursor %s naming no node or attribute', (cursor) => {
      expect(() => search(board, { text: 'lease' }, { cursor })).toThrow(
        RangeError,
      );
    });
  });

  describe('ambiguous cursor', () => {
    it('should reject a cursor naming a ref several nodes carry', () => {
      const document = parse(
        '::note#X\nfoo 1\n;;\n\n:: state:note#X\nfoo 3\n;;\n',
      );

      expect(() => search(document, { text: 'foo' }, { cursor: 'X' })).toThrow(
        RangeError,
      );
    });

    it('should reject a bare cursor carried in several documents, and take one naming its document', () => {
      const documents = [
        { uri: 'state.mdcx', document: board },
        { uri: 'copy.mdcx', document: board },
      ];

      expect(() =>
        search(documents, { text: 'lease' }, { cursor: 'T1' }),
      ).toThrow(RangeError);
      expect(
        hitsOf(
          search(documents, { text: 'lease' }, { cursor: 'copy.mdcx#T2' }),
        ).map(({ attributes }) => attributes?.path),
      ).toEqual([[4, 0]]);
    });
  });

  describe('input', () => {
    it.each<{ shape: string; documents: unknown }>([
      {
        shape: 'a document entry without a uri',
        documents: [{ document: {} }],
      },
      { shape: 'a document entry that is not an object', documents: [1] },
      {
        shape: 'a document entry with an empty uri',
        documents: [{ uri: '', document: board }],
      },
      {
        shape: 'two document entries with one uri',
        documents: [
          { uri: 'state.mdcx', document: board },
          { uri: 'state.mdcx', document: journal },
        ],
      },
    ])('should reject $shape', ({ documents }) => {
      expect(() =>
        search(documents as Mdcx<string>, { text: 'lease' }),
      ).toThrow(TypeError);
    });

    it('should reject a malformed query', () => {
      expect(() => search(board, { text: '' })).toThrow(TypeError);
    });

    it('should leave the searched document unchanged', () => {
      const before = board.json();

      search(board, { text: 'lease' });

      expect(board.json()).toEqual(before);
    });

    it('should pass through an error the predicate throws', () => {
      const failure = new Error('boom');

      expect(() =>
        search(board, () => {
          throw failure;
        }),
      ).toThrow(failure);
    });
  });
});
