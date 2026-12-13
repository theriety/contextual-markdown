import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { select } from '#select';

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
  describe('references', () => {
    it('should list the refs an attribute names, as a bare ref the document carries or as a link target', () => {
      const [task] = select(board, { ref: 'T2' });
      const [note] = select(board, { ref: 'N1' });

      expect(task?.references).toEqual([
        { ref: 'T1', via: 'attribute', attribute: 'dependsOn' },
        {
          ref: 'sc-1',
          document: 'goal.mdcx',
          via: 'attribute',
          attribute: 'acceptance',
        },
      ]);
      expect(note?.references).toEqual([
        { ref: 'T2', via: 'attribute', attribute: 'evidence' },
      ]);
    });

    it('should list the link targets in a block own text', () => {
      const [paragraph] = select(board, { text: 'builds on' });

      expect(paragraph?.references).toEqual([
        { ref: 'T1', via: 'link' },
        { ref: 'sc-1', document: 'goal.mdcx', via: 'link' },
      ]);
    });

    it('should read front matter as the root attributes', () => {
      expect(select(board, { node: 'state:board' })[0]?.references).toEqual([
        { ref: 'T1', via: 'attribute', attribute: 'currentTask' },
      ]);
    });

    it('should list no reference for a block holding other blocks or for an inline node', () => {
      const [task] = select(board, { ref: 'T1' });
      const links = select(board, { node: 'common:link' });

      expect(task?.references).toEqual([]);
      expect(links.map(({ references }) => references)).toEqual([[], []]);
    });

    it('should ignore links to another scheme and links without a ref', () => {
      const document = parse(
        '[a](https://example.com/page#T1) [b](notes.md) [c](#) [d](#not%20a%20ref) [e](../README.md#install) [f](//host/a#top) [g](?tab=1#top)\n',
      );

      expect(
        select(document, { node: 'common:paragraph' })[0]?.references,
      ).toEqual([]);
    });
  });

  describe('refersTo', () => {
    it('should match nodes pointing at a ref through an attribute or a link', () => {
      expect(placesOf(select(board, { refersTo: 'T1' }))).toEqual([
        [],
        [3],
        [3, 1],
      ]);
      expect(placesOf(select(board, { refersTo: ['T1', 'T2'] }))).toEqual([
        [],
        [3],
        [3, 1],
        [4],
      ]);
    });

    it('should match a ref in a named document only', () => {
      expect(
        placesOf(
          select(board, { refersTo: { ref: 'sc-1', document: 'goal.mdcx' } }),
        ),
      ).toEqual([[3], [3, 1]]);
      expect(
        select(board, { refersTo: { ref: 'sc-1', document: 'plan.mdcx' } }),
      ).toEqual([]);
    });

    it('should read only the named attributes, taking every string in them as a ref', () => {
      expect(
        placesOf(
          select(board, { refersTo: { ref: 'T1', attributes: ['dependsOn'] } }),
        ),
      ).toEqual([[3], [3, 1]]);
      expect(
        placesOf(
          select(board, { refersTo: { ref: 'alice', attributes: ['owner'] } }),
        ),
      ).toEqual([[3]]);
      expect(select(board, { refersTo: 'alice' })).toEqual([]);
    });

    it('should not take a bare value naming no ref in the document as a reference', () => {
      expect(select(board, { refersTo: 'fff' })).toEqual([]);
    });

    it.each<{ shape: string; refersTo: unknown }>([
      { shape: 'a number', refersTo: 1 },
      { shape: 'an empty ref', refersTo: '' },
      { shape: 'a non-string ref', refersTo: { ref: [1] } },
      { shape: 'a non-string document', refersTo: { ref: 'a', document: 1 } },
      {
        shape: 'a non-list of attributes',
        refersTo: { ref: 'a', attributes: 'x' },
      },
      { shape: 'an unknown option', refersTo: { ref: 'a', depth: 2 } },
    ])('should reject $shape', ({ refersTo }) => {
      expect(() => select(board, { refersTo } as NodeQuery)).toThrow(TypeError);
    });
  });
});
