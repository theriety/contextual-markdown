import { describe, expect, it, vi } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import type {
  OmitPredicate,
  OmitRule,
  OmitTarget,
  StringifyOptions,
} from '#stringifier/types';

const includes: StringifyOptions['includes'] = [
  'meta',
  'type',
  'reference',
  'attributes',
];
const typed: StringifyOptions = { includes, defaultNodeKind: 'common' };

const HIT =
  ':: mdcx:hit { line: 4, col: 2 }\n  The :mdcx:mark[lease]{ term: 0 } must be :[held]{ k: 1 }.\n';
const BOARD =
  '---\nkind: state\ntype: board\ntitle: B\nowner: me\n---\n\n:: state:task { draft: true, size: 2 } #T1\n  One\n\n:: state:task #T2\n  Two\n';
const FRONT = '---\n{ kind: state, type: board, title: B, owner: me }\n---';
const TABLE = '| a | b |\n| --- | --- |\n| :[c]{ k: 1 } | d |\n| e | f |\n';

/**
 * writes a source with the typed options and an omit option
 * @param source document source
 * @param omit rules to apply
 * @param options other stringify options
 * @returns the written source
 */
function write(
  source: string,
  omit: OmitRule | readonly OmitRule[],
  options: StringifyOptions = typed,
): string {
  return stringify(parse(source), { ...options, omit });
}

describe('fn:stringify', () => {
  describe('omit', () => {
    it.each<{
      name: string;
      source: string;
      omit: OmitRule | readonly OmitRule[];
      expected: string;
    }>([
      {
        name: 'an attribute of every node that carries it',
        source: HIT,
        omit: { attribute: ['col', 'term'] },
        expected:
          ':: mdcx:hit { line: 4 }\n  The :mdcx:mark[lease] must be :[held]{ k: 1 }.',
      },
      {
        name: 'an inline node with its text',
        source: HIT,
        omit: { node: 'mdcx:mark' },
        expected:
          ':: mdcx:hit { col: 2, line: 4 }\n  The  must be :[held]{ k: 1 }.',
      },
      {
        name: 'the annotation of an application node, keeping its content',
        source: HIT,
        omit: { node: ['mdcx:mark', 'mdcx:hit'], unwrap: true },
        expected: 'The lease must be :[held]{ k: 1 }.',
      },
      {
        name: 'the annotation of a native node, keeping the node',
        source: HIT,
        omit: (target) =>
          !('attribute' in target) && target.node.kind === 'common'
            ? 'unwrap'
            : false,
        expected:
          ':: mdcx:hit { col: 2, line: 4 }\n  The :mdcx:mark[lease]{ term: 0 } must be held.',
      },
      {
        name: 'the annotation of a native block, keeping its content',
        source: ':: { k: 1 } #p\n  a\n\nq\n',
        omit: { node: 'common:paragraph', unwrap: true },
        expected: 'a\n\nq',
      },
      {
        name: 'nothing of a root a node rule selects',
        source: BOARD,
        omit: [{ node: 'state:board' }, { node: 'state:board', unwrap: true }],
        expected: `${FRONT}\n\n:: state:task { draft: true, size: 2 } #T1\n  One\n\n:: state:task #T2\n  Two`,
      },
      {
        name: 'only the node every field of one rule matches',
        source: BOARD,
        omit: { node: 'state:task', ref: 'T1' },
        expected: `${FRONT}\n\n:: state:task #T2\n  Two`,
      },
      {
        name: 'every node any rule matches',
        source: BOARD,
        omit: [{ node: 'state:task' }, { ref: 'T1' }],
        expected: FRONT,
      },
      {
        name: 'a front matter key as a root attribute',
        source: BOARD,
        omit: { attribute: ['owner', 'draft'] },
        expected:
          '---\n{ kind: state, type: board, title: B }\n---\n\n:: state:task { size: 2 } #T1\n  One\n\n:: state:task #T2\n  Two',
      },
      {
        name: 'the reference of a node whose attributes all go',
        source: BOARD,
        omit: { ref: 'T1', attribute: ['draft', 'size'] },
        expected: `${FRONT}\n\n:: state:task #T1\n  One\n\n:: state:task #T2\n  Two`,
      },
      {
        name: 'a paragraph left without content',
        source: 'a\n\nq\n',
        omit: (target) =>
          !('attribute' in target) &&
          target.path.join(',') === 'children,0,children,0',
        expected: 'q',
      },
      {
        name: 'a list left without items',
        source: '- a\n- b\n\nq\n',
        omit: { node: 'common:listItem' },
        expected: 'q',
      },
      {
        name: 'a table body row',
        source: TABLE,
        omit: { row: 'e' },
        expected:
          '| a            | b   |\n| --- | --- |\n| :[c]{ k: 1 } | d   |',
      },
    ])('should leave out $name', ({ source, omit, expected }) => {
      const written = write(source, omit);

      expect(written).toBe(expected);
    });

    it.each<{
      name: string;
      source: string;
      omit: OmitRule | readonly OmitRule[];
      expected: string;
    }>([
      {
        name: 'an application block left without content',
        source: '::note{a: 1}\n:tag[x]\n;;\n\nb\n',
        omit: { node: 'custom:tag' },
        expected: 'b',
      },
      {
        name: 'an inline annotation left without content',
        source: 'a :note[:tag[x]]{c: 1} b\n',
        omit: { node: 'custom:tag' },
        expected: 'a  b',
      },
      {
        name: 'a delete left without content',
        source: 'a ~~:tag[x]~~ b\n',
        omit: { node: 'custom:tag' },
        expected: 'a  b',
      },
      {
        name: 'a strong left without content',
        source: 'a **:tag[x]** b\n',
        omit: { node: 'custom:tag' },
        expected: 'a  b',
      },
      {
        name: 'an annotated emphasis left without content',
        source: 'a :[*:tag[x]*]{c: 1} b\n',
        omit: { node: 'custom:tag' },
        expected: 'a  b',
      },
      {
        name: 'an unwrapped emphasis left without content',
        source: 'a :[*:tag[x]*]{c: 1} b\n',
        omit: [
          { node: 'custom:tag' },
          { node: 'common:emphasis', unwrap: true },
        ],
        expected: 'a  b',
      },
    ])('should leave out $name', ({ source, omit, expected }) => {
      const written = stringify(parse(source), { omit });

      expect(written).toBe(expected);
      expect(() => parse(written)).not.toThrow();
    });

    it.each<{ name: string; source: string; omit: OmitRule; expected: string }>(
      [
        {
          name: 'a paragraph',
          source: 'x\n',
          omit: { node: 'custom:paragraph', unwrap: true },
          expected: 'x',
        },
        {
          name: 'a list',
          source: '- a\n- b\n',
          omit: { node: 'custom:list', unwrap: true },
          expected: '- a\n- b',
        },
        {
          name: 'a heading',
          source: '# h\n',
          omit: { node: 'custom:heading', unwrap: true },
          expected: '# h',
        },
        {
          name: 'a paragraph of another kind',
          source: ':: state:{a: 1}\nx\n',
          omit: { node: 'state:paragraph', unwrap: true },
          expected: 'x',
        },
      ],
    )(
      'should write an unwrapped $name with no annotation under a non-common default kind',
      ({ source, omit, expected }) => {
        const written = stringify(
          parse(source, { defaultNodeKind: 'custom' }),
          {
            includes,
            defaultNodeKind: 'custom',
            omit,
          },
        );

        expect(written).toBe(expected);
      },
    );

    it.each<{ name: string; source: string; expected: string }>([
      {
        name: 'a link reference',
        source: '[x] y\n\n[x]: http://u\n',
        expected: 'x y',
      },
      {
        name: 'a full link reference with formatted content',
        source: '[*e*][x] y\n\n[x]: http://u\n',
        expected: '*e* y',
      },
      {
        name: 'an image reference',
        source: '![alt][x] y\n\n[x]: http://u\n',
        expected: 'alt y',
      },
      {
        name: 'an image reference without alt text',
        source: 'a ![][x] b\n\n[x]: http://u\n',
        expected: 'a  b',
      },
    ])(
      'should write $name whose definition goes as its content',
      ({ source, expected }) => {
        const written = write(source, { node: 'common:definition' });

        expect(written).toBe(expected);
      },
    );

    it('should write an omitted table cell and header row empty', () => {
      const written = write(TABLE, [
        { row: 'a' },
        (target) =>
          !('attribute' in target) &&
          target.node.type === 'tableCell' &&
          target.path.at(-1) === 1 &&
          target.path.at(-3) === 2,
      ]);
      const [table] = parse(written).json().children;

      expect(table).toMatchObject({
        type: 'table',
        children: [
          { children: [{ children: [] }, { children: [] }] },
          {
            children: [
              { children: [{ value: 'c' }] },
              { children: [{ value: 'd' }] },
            ],
          },
          { children: [{ children: [{ value: 'e' }] }, { children: [] }] },
        ],
      });
    });

    it('should write no annotation for a node whose written attributes all go', () => {
      const options: StringifyOptions = { includes: ['attributes'] };

      const written = write(
        HIT,
        { attribute: ['line', 'col', 'term', 'k'] },
        options,
      );

      expect(written).toBe(stringify(parse(HIT), { includes: [] }));
    });

    it('should offer each node, then its written attributes, in document order', () => {
      const omit = vi.fn<OmitPredicate>(() => false);

      write('a :[b]{ k: 1 }\n', omit);

      expect(omit.mock.calls.map(([target]) => target)).toEqual([
        {
          node: expect.objectContaining({ type: 'paragraph' }),
          path: ['children', 0],
        },
        {
          node: expect.objectContaining({ value: 'a ' }),
          path: ['children', 0, 'children', 0],
        },
        {
          node: expect.objectContaining({ value: 'b' }),
          path: ['children', 0, 'children', 1],
        },
        {
          node: expect.objectContaining({ value: 'b' }),
          path: ['children', 0, 'children', 1],
          attribute: { name: 'k', value: 1 },
        },
      ] satisfies OmitTarget[]);
    });

    it('should offer no attribute that includes leaves out', () => {
      const omit = vi.fn<OmitPredicate>(() => false);

      write(BOARD, omit, { includes: ['type'] });

      expect(omit.mock.calls.some(([target]) => 'attribute' in target)).toBe(
        false,
      );
    });

    it('should offer root attributes only when meta is included', () => {
      const omit = vi.fn<OmitPredicate>(() => false);

      write(BOARD, omit, { includes: ['meta'] });

      expect(
        omit.mock.calls
          .map(([target]) => target)
          .filter((target) => 'attribute' in target)
          .map(({ attribute, path }) => [path, attribute.name]),
      ).toEqual([
        [[], 'title'],
        [[], 'owner'],
      ]);
    });

    it('should not offer the descendants of an omitted node', () => {
      const omit = vi.fn(
        (target: OmitTarget) =>
          !('attribute' in target) && target.node.type === 'paragraph',
      );

      write('a *b*\n', omit);

      expect(omit).toHaveBeenCalledTimes(1);
    });

    it('should pass on an error a predicate throws', () => {
      const failure = new Error('rule failed');

      expect(() =>
        write(HIT, () => {
          throw failure;
        }),
      ).toThrow(failure);
    });

    it('should leave the document unchanged', () => {
      const document = parse(BOARD);
      const before = JSON.stringify(document.json());

      stringify(document, {
        ...typed,
        omit: [{ node: 'state:task', unwrap: true }, { attribute: 'owner' }],
      });

      expect(JSON.stringify(document.json())).toBe(before);
    });

    it.each<[string, unknown]>([
      ['a rule that is neither a matcher nor a predicate', 'x'],
      ['a rule list holding a non-rule', [1]],
      ['an attribute that is not a name', { attribute: 1 }],
      ['an attribute list holding a non-name', { attribute: ['a', 1] }],
      ['an unwrap that is not true', { unwrap: false }],
      ['an unwrap of attributes', { attribute: 'a', unwrap: true }],
      ['a malformed node query', { node: 5 }],
    ])('should reject %s', (_, omit) => {
      expect(() => write(HIT, omit as OmitRule)).toThrow(TypeError);
    });

    it.each<[string, unknown]>([
      ['a string', 'x'],
      ['nothing', undefined],
      ['a number', 1],
    ])('should reject a predicate answering a node with %s', (_, answer) => {
      expect(() =>
        write(HIT, () => answer as ReturnType<OmitPredicate>),
      ).toThrow(TypeError);
    });

    it.each<[string, unknown]>([
      ['a string', 'x'],
      ['nothing', undefined],
      ['a number', 1],
    ])(
      'should reject a predicate answering an attribute with %s',
      (_, answer) => {
        expect(() =>
          write(HIT, (target) =>
            'attribute' in target
              ? (answer as ReturnType<OmitPredicate>)
              : false,
          ),
        ).toThrow(TypeError);
      },
    );

    it('should reject a predicate that unwraps an attribute', () => {
      expect(() =>
        write(HIT, (target) => ('attribute' in target ? 'unwrap' : false)),
      ).toThrow(TypeError);
    });
  });
});
