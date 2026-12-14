import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { parse } from '#parse';
import { select } from '#select';
import { compileText } from '#selector/text';

import type { NodeMatch, NodeQuery } from '#selector/types';

const board = parse(
  readFileSync(new URL('fixtures/board.mdcx', import.meta.url), 'utf8'),
);

/**
 * lists the child indexes leading to each match
 * @param matches selected nodes
 * @returns each match's path without the `children` keys
 */
function placesOf(matches: readonly NodeMatch[]): number[][] {
  return matches.map(({ path }) =>
    path.filter((key): key is number => typeof key === 'number'),
  );
}

describe('fn:select', () => {
  describe('text', () => {
    it('should match the blocks whose own text holds the word, ignoring case', () => {
      expect(placesOf(select(board, { text: 'LEASE' }))).toEqual([
        [2, 1],
        [2, 2],
        [3, 2, 1, 1],
        [4, 0],
      ]);
    });

    it('should match only whole words when asked', () => {
      expect(
        placesOf(
          select(board, { text: { pattern: 'lease', wholeWord: true } }),
        ),
      ).toEqual([
        [2, 1],
        [2, 2],
        [3, 2, 1, 1],
      ]);
    });

    it('should keep case when ignoreCase is false', () => {
      expect(
        select(board, { text: { pattern: 'LEASE', ignoreCase: false } }),
      ).toEqual([]);
    });

    it('should keep a regular expression flags unless ignoreCase is given', () => {
      expect(select(board, { text: /LEASE/ })).toEqual([]);
      expect(
        placesOf(
          select(board, { text: { pattern: /LEASE r/, ignoreCase: true } }),
        ),
      ).toEqual([[3, 2, 1, 1]]);
      expect(
        select(board, { text: { pattern: /LEASE R/i, ignoreCase: false } }),
      ).toEqual([]);
    });

    it('should match any one of several patterns', () => {
      expect(placesOf(select(board, { text: ['weekly', /renew/] }))).toEqual([
        [3, 2, 1, 1],
        [4, 0],
      ]);
    });

    it('should read headings, cells, and text across inline nodes', () => {
      expect(placesOf(select(board, { text: 'state_find' }))).toEqual([[3, 0]]);
      expect(placesOf(select(board, { text: 'on search and the' }))).toEqual([
        [3, 1],
      ]);
      expect(placesOf(select(board, { text: 'the lease check' }))).toEqual([
        [2, 2],
      ]);
    });

    it('should never read link targets, attributes, or annotation syntax as text', () => {
      expect(select(board, { text: 'sc-1' })).toEqual([]);
      expect(select(board, { text: 'Bob' })).toEqual([]);
      expect(select(board, { text: 'state:task' })).toEqual([]);
    });

    it('should let a space in a pattern match a line break', () => {
      const document = parse('a lease\nmust hold\n');

      expect(placesOf(select(document, { text: 'lease must' }))).toEqual([[0]]);
    });

    it('should read a hard break as a line break', () => {
      const document = parse('a lease\\\nrenewed\n');

      expect(placesOf(select(document, { text: 'lease renewed' }))).toEqual([
        [0],
      ]);
      expect(placesOf(select(document, { text: 'leaserenewed' }))).toEqual([]);
    });

    it('should never match a pattern that finds only empty text', () => {
      const document = parse('abc\n\naxb\n');

      expect(placesOf(select(document, { text: /x*/u }))).toEqual([[1]]);
    });

    it('should read the value of a code block', () => {
      const document = parse('```\nlease\n```\n');

      expect(placesOf(select(document, { text: 'lease' }))).toEqual([[0]]);
    });

    it('should combine with other criteria', () => {
      expect(
        placesOf(select(board, { text: 'lease', within: { ref: 'T1' } })),
      ).toEqual([
        [2, 1],
        [2, 2],
      ]);
      expect(
        placesOf(select(board, { text: 'lease', axis: 'parent' })),
      ).toEqual([[2], [3, 2, 1], [4]]);
    });

    it.each<{ shape: string; text: unknown }>([
      { shape: 'an empty pattern', text: '' },
      { shape: 'an empty list', text: [] },
      { shape: 'a number', text: 1 },
      { shape: 'an empty pattern in a list', text: ['a', ''] },
      { shape: 'a non-boolean flag', text: { pattern: 'a', wholeWord: 'yes' } },
      { shape: 'an unknown option', text: { pattern: 'a', fuzzy: true } },
      { shape: 'a missing pattern', text: { ignoreCase: true } },
    ])('should reject $shape', ({ text }) => {
      expect(() => select(board, { text } as NodeQuery)).toThrow(TypeError);
    });
  });

  describe('where', () => {
    it('should match text inside a string attribute', () => {
      expect(
        placesOf(
          select(board, {
            node: 'state:task',
            where: { owner: { matches: 'bob' } },
          }),
        ),
      ).toEqual([[2]]);
    });

    it('should match text inside any string of an array attribute', () => {
      expect(
        placesOf(select(board, { where: { dependsOn: { matches: /^T\d$/ } } })),
      ).toEqual([[3]]);
    });

    it('should apply text options to an attribute', () => {
      expect(
        select(board, {
          where: { owner: { matches: { pattern: 'ali', wholeWord: true } } },
        }),
      ).toEqual([]);
    });

    it('should never match a value that is not text', () => {
      const document = parse(':: {n: 1, on: true} #n\n  x\n');

      expect(select(document, { where: { n: { matches: '1' } } })).toEqual([]);
      expect(select(document, { where: { on: { matches: 'true' } } })).toEqual(
        [],
      );
    });

    it('should negate a text condition', () => {
      expect(
        placesOf(
          select(board, {
            node: 'state:task',
            where: { owner: { not: { matches: 'bob' } } },
          }),
        ),
      ).toEqual([[3]]);
    });

    it('should hand an attribute value to a function condition', () => {
      const condition = vi.fn(
        (value: unknown) => Array.isArray(value) && value.length > 0,
      );

      expect(
        placesOf(
          select(board, {
            node: 'state:task',
            where: { dependsOn: condition },
          }),
        ),
      ).toEqual([[3]]);
      expect(condition.mock.calls).toEqual([[undefined], [['T1']]]);
    });

    it.each<{ shape: string; condition: unknown }>([
      { shape: 'a non-text pattern', condition: { matches: 1 } },
      { shape: 'an empty pattern', condition: { matches: '' } },
      { shape: 'an extra operator', condition: { matches: 'a', in: [] } },
    ])('should reject $shape', ({ condition }) => {
      expect(() =>
        select(board, { where: { owner: condition } } as NodeQuery),
      ).toThrow(TypeError);
    });
  });
});

describe('fn:compileText', () => {
  it('should list occurrences in text order, keeping the earlier pattern where two overlap', () => {
    const find = compileText({ pattern: ['ease', 'lease', 'a', 'le'] });

    expect(find('a lease')).toEqual([
      { start: 0, end: 1, term: 2 },
      { start: 2, end: 7, term: 1 },
    ]);
  });
});
