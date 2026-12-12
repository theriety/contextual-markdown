import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { select } from '#select';

import type { NodeMatch } from '#selector/types';

const outline = [
  '# Plan',
  '',
  'Intro.',
  '',
  '## Tasks',
  '',
  ':: custom:task {status: open} #t1',
  '  Ship :x[it]{a: 1}#in1.',
  ';; #t1',
  '',
  '### Notes',
  '',
  'Note text.',
  '',
  '## Evidence',
  '',
  '| Name | State |',
  '| --- | --- |',
  '| Alice | Ready |',
  '| :x[Bob]{a: 2}#bob | Blocked |',
  '',
  ':: custom:box #box',
  '  ### Tasks',
  '',
  '  Boxed.',
  ';; #box',
  '',
].join('\n');

/**
 * lists the `kind:type` selector of each match in result order
 * @param matches selected nodes
 * @returns each match's namespace-qualified type
 */
function typesOf(matches: readonly NodeMatch[]): string[] {
  return matches.map(({ node }) => `${node.kind ?? 'common'}:${node.type}`);
}

describe('fn:select', () => {
  describe('sections', () => {
    it('should return every heading with the title and the siblings it owns', () => {
      expect(typesOf(select(parse(outline), { section: 'Tasks' }))).toEqual([
        'common:heading',
        'custom:task',
        'common:heading',
        'common:paragraph',
        'common:heading',
        'common:paragraph',
      ]);
    });

    it('should follow a heading path from an enclosing section', () => {
      expect(
        typesOf(
          select(parse(outline), { section: { path: ['Plan', 'Tasks'] } }),
        ),
      ).toEqual([
        'common:heading',
        'custom:task',
        'common:heading',
        'common:paragraph',
      ]);
    });

    it('should follow a heading path into a block nested in a section', () => {
      expect(
        select(parse(outline), {
          section: { path: ['Evidence', 'Tasks'] },
        }).map(({ path }) => path),
      ).toEqual([
        ['children', 8, 'children', 0],
        ['children', 8, 'children', 1],
      ]);
    });

    it('should match any of several section selectors of either form', () => {
      expect(
        select(parse(outline), {
          section: ['Notes', { path: ['Evidence', 'Tasks'] }],
        }).map(({ path }) => path),
      ).toEqual([
        ['children', 4],
        ['children', 5],
        ['children', 8, 'children', 0],
        ['children', 8, 'children', 1],
      ]);
    });

    it('should not let a heading path skip a level', () => {
      expect(
        select(parse(outline), { section: { path: ['Plan', 'Notes'] } }),
      ).toEqual([]);
    });

    it('should match nothing when the heading path does not enclose the heading', () => {
      expect(
        select(parse(outline), { section: { path: ['Evidence', 'Notes'] } }),
      ).toEqual([]);
      expect(
        select(parse(outline), { section: { path: ['Draft', 'Plan'] } }),
      ).toEqual([]);
    });

    it('should match any of several sections and narrow by the other criteria', () => {
      expect(
        select(parse(outline), {
          section: ['Notes', 'Evidence'],
          node: 'custom:*',
        }).map(({ node }) => node.ref),
      ).toEqual(['box']);
    });

    it('should reach inline annotations inside a section through a scope', () => {
      expect(
        select(parse(outline), {
          within: { section: 'Tasks' },
          node: 'custom:x',
        }).map(({ node }) => node.ref),
      ).toEqual(['in1']);
    });
  });

  describe('table rows', () => {
    it('should return rows by their first-cell text', () => {
      expect(
        select(parse(outline), { row: ['Alice', 'Name'] }).map(
          ({ path }) => path,
        ),
      ).toEqual([
        ['children', 7, 'children', 0],
        ['children', 7, 'children', 1],
      ]);
    });

    it('should not match a row by a value outside its first cell', () => {
      expect(select(parse(outline), { row: 'Ready' })).toEqual([]);
    });

    it('should match only native table rows', () => {
      expect(
        select(parse(':: acme:tableRow #r\n  Alice\n;; #r'), { row: 'Alice' }),
      ).toEqual([]);
    });

    it('should read the first-cell text through inline annotations', () => {
      expect(
        select(parse(outline), { within: { row: 'Bob' }, where: { a: 2 } }).map(
          ({ node }) => node.ref,
        ),
      ).toEqual(['bob']);
    });
  });

  describe('source ranges', () => {
    it.each([
      {
        context: 'a paragraph',
        source:
          'Lead :notion:person[Alice **B**]{role: lead, tags: [a, b]}#alice tail.',
        ref: 'alice',
        expected: ':notion:person[Alice **B**]{role: lead, tags: [a, b]}#alice',
      },
      {
        context: 'a quote',
        source: '> quoted :p[x]{k: v}#q1 end',
        ref: 'q1',
        expected: ':p[x]{k: v}#q1',
      },
      {
        context: 'a block body',
        source:
          ':: state:task {status: done} #t1\n  Body with :x[y]{a: 1}#in1 here.\n;; #t1',
        ref: 'in1',
        expected: ':x[y]{a: 1}#in1',
      },
      {
        context: 'a nested list',
        source: '- item\n  - nested :[**bold**]{z: 2}#b1',
        ref: 'b1',
        expected: ':[**bold**]{z: 2}#b1',
      },
      {
        context: 'a table cell',
        source: '| Name |\n| --- |\n| :x[Al]{a: "}"}#c1 |',
        ref: 'c1',
        expected: ':x[Al]{a: "}"}#c1',
      },
      {
        context: 'a block annotation',
        source:
          'Before.\n\n:: state:task {status: done} #t1\n  Body.\n;; #t1\n\nAfter.',
        ref: 't1',
        expected: ':: state:task {status: done} #t1\n  Body.\n;; #t1',
      },
    ])(
      'should range an annotation in $context over exactly its source',
      ({ source, ref, expected }) => {
        const [match] = select(parse(source), { ref });

        expect(
          source.slice(match?.range?.start.offset, match?.range?.end.offset),
        ).toBe(expected);
      },
    );
  });
});
