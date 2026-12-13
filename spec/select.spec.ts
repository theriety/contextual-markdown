import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { Mdcx } from '#mdcx';
import { parse } from '#parse';
import { select } from '#select';

import type { NodeMatch, NodeQuery } from '#selector/types';

import type { MdcxRoot } from '#types';

const stream = readFileSync(
  new URL('selector/fixtures/stream.mdcx', import.meta.url),
  'utf8',
);
const history = readFileSync(
  new URL('selector/fixtures/history.mdcx', import.meta.url),
  'utf8',
);
const unresolved = readFileSync(
  new URL('selector/fixtures/unresolved.mdcx', import.meta.url),
  'utf8',
);
const prose = [
  '# Notes',
  '',
  'Ask :notion:person[Alice]{role: lead}#alice and :notion:person[Bob]{role: reviewer}#bob about :[this]{urgent: true}#topic.',
  '',
  ':: custom:box {tone: info} #box',
  '  Inside :notion:person[Cara]{role: lead}#cara.',
  ';; #box',
  '',
].join('\n');

/**
 * lists the references of matches in result order
 * @param matches selected nodes
 * @returns each match's reference, or undefined for an unreferenced node
 */
function refsOf(matches: readonly NodeMatch[]): Array<string | undefined> {
  return matches.map(({ node }) => node.ref);
}

/**
 * lists the `kind:type` selector of each match in result order
 * @param matches selected nodes
 * @returns each match's namespace-qualified type
 */
function typesOf(matches: readonly NodeMatch[]): string[] {
  return matches.map(({ node }) => `${node.kind ?? 'common'}:${node.type}`);
}

describe('fn:select', () => {
  describe('node selectors', () => {
    it('should match every node of a qualified type in document order', () => {
      expect(refsOf(select(parse(stream), { node: 'state:task' }))).toEqual([
        'task-LFE',
        'task-JSN',
      ]);
    });

    it('should match any of several selectors, including wildcards', () => {
      expect(
        refsOf(
          select(parse(stream), {
            node: ['state:note', 'state:completion', 'other:*'],
          }),
        ),
      ).toEqual(['note-zod-only', 'completion']);
      expect(typesOf(select(parse(prose), { node: 'notion:*' }))).toEqual([
        'notion:person',
        'notion:person',
        'notion:person',
      ]);
    });

    it('should match the document root by its own classification', () => {
      expect(select(parse(stream), { node: 'state:stream' })).toEqual([
        expect.objectContaining({ path: [] }),
      ]);
    });

    it('should match native nodes through the common namespace', () => {
      expect(
        typesOf(select(parse(stream), { node: 'common:heading' })),
      ).toEqual(['common:heading', 'common:heading', 'common:heading']);
    });
  });

  describe('references', () => {
    it('should return the referenced node with its structural path and source range', () => {
      const [match] = select(parse(unresolved), { ref: 'q-2' });

      expect(match?.path).toEqual(['children', 2]);
      expect(
        unresolved.slice(match?.range?.start.offset, match?.range?.end.offset),
      ).toBe(
        ':: state:question {text: Does the vendor bundle need minification?, owner: ../../../actors.mdcx#tech-lead, waitingSince: 2026-12-05T20:00:00Z, awaitingUser: false, resolvedAt: 2026-12-05T21:00:00Z, answer: Yes to stay under the jj limit} #q-2',
      );
    });

    it('should match any of several references in document order', () => {
      expect(
        refsOf(select(parse(stream), { ref: ['completion', 'task-JSN'] })),
      ).toEqual(['task-JSN', 'completion']);
    });

    it('should match nothing when no node carries the reference', () => {
      expect(select(parse(stream), { ref: 'task-missing' })).toEqual([]);
    });

    it('should select inline annotations by reference like blocks', () => {
      expect(typesOf(select(parse(prose), { ref: ['bob', 'topic'] }))).toEqual([
        'notion:person',
        'common:text',
      ]);
    });
  });

  describe('spans', () => {
    it('should return the sibling run between two references inclusively', () => {
      expect(
        refsOf(
          select(parse(history), {
            span: { from: 'check-219-1', to: 'direction-1' },
          }),
        ),
      ).toEqual(['check-219-1', 'sync-1', 'direction-1']);
    });

    it('should narrow a span by the other criteria', () => {
      expect(
        refsOf(
          select(parse(history), {
            span: { from: 'event-14', to: 'raw-9' },
            node: 'state:*',
            where: { topic: 'scope' },
          }),
        ),
      ).toEqual(['direction-1', 'direction-2']);
    });

    it('should return a one-node run when both ends name the same node', () => {
      expect(
        refsOf(
          select(parse(history), { span: { from: 'sync-1', to: 'sync-1' } }),
        ),
      ).toEqual(['sync-1']);
    });

    it('should match nothing when an end is not in the document', () => {
      expect(
        select(parse(history), { span: { from: 'sync-1', to: 'missing' } }),
      ).toEqual([]);
    });

    it('should reject a span whose end precedes its start', () => {
      expect(() =>
        select(parse(history), { span: { from: 'raw-9', to: 'event-14' } }),
      ).toThrow(
        new RangeError(
          'Span end "event-14" precedes its start "raw-9" in the document.',
        ),
      );
    });

    it('should reject a span whose ends are not siblings', () => {
      expect(() =>
        select(parse(prose), { span: { from: 'alice', to: 'cara' } }),
      ).toThrow(
        new RangeError('Span ends "alice" and "cara" are not siblings.'),
      );
    });

    it('should run a span over the document root alone', () => {
      expect(
        select(parse('---\nref: doc\n---\nHi'), {
          span: { from: 'doc', to: 'doc' },
        }),
      ).toEqual([expect.objectContaining({ path: [] })]);
    });

    it('should resolve span ends only among nodes of the selected types', () => {
      const shared = parse(
        ':a:x[one]#dup and :b:x[two]#dup and :b:x[three]#end',
      );

      expect(
        refsOf(
          select(shared, { node: 'b:*', span: { from: 'dup', to: 'end' } }),
        ),
      ).toEqual(['dup', 'end']);
    });

    it('should reject a span end whose reference exists in several namespaces', () => {
      const shared = parse(
        '---\nref: dup\n---\n:b:x[two]#dup and :c:x[three]#end',
      );

      expect(() =>
        select(shared, { span: { from: 'dup', to: 'end' } }),
      ).toThrow(
        new RangeError(
          'Reference "dup" exists in several namespaces (common, b); a span needs a unique reference.',
        ),
      );
    });
  });

  describe('attribute conditions', () => {
    it('should match a scalar attribute by equality', () => {
      expect(
        refsOf(select(parse(stream), { where: { status: 'superseded' } })),
      ).toEqual(['task-JSN']);
      expect(
        refsOf(select(parse(unresolved), { where: { awaitingUser: false } })),
      ).toEqual(['q-2']);
    });

    it('should match any of several values', () => {
      expect(
        refsOf(
          select(parse(history), {
            where: { verification: { in: ['unverified', 'verified'] } },
          }),
        ),
      ).toEqual(['event-14', 'trap-01', 'decision-json-schema']);
    });

    it('should match structured values by deep equality', () => {
      expect(
        refsOf(
          select(parse(stream), {
            where: {
              owner: { equals: { agent: 'tech-lead', role: 'Tech lead' } },
            },
          }),
        ),
      ).toEqual(['task-LFE']);
      expect(
        refsOf(
          select(parse(history), {
            where: { supersedes: { in: [['#direction-1']] } },
          }),
        ),
      ).toEqual(['direction-2']);
      expect(
        refsOf(
          select(parse(stream), {
            where: {
              owner: { in: ['Tech lead', { role: 'Tech lead', name: 'lead' }] },
            },
          }),
        ),
      ).toEqual([]);
      expect(
        refsOf(
          select(parse(stream), {
            where: { owner: { in: [{ role: 'Tech lead' }, ['Tech lead']] } },
          }),
        ),
      ).toEqual(['task-JSN']);
      expect(
        select(parse(history), { where: { supersedes: { equals: {} } } }),
      ).toEqual([]);
    });

    it('should match array attributes containing a value', () => {
      expect(
        refsOf(
          select(parse(history), {
            where: { unmet: { includes: 'evidence' } },
          }),
        ),
      ).toEqual(['trap-01']);
      expect(
        refsOf(
          select(parse(stream), {
            where: { owner: { includes: 'Tech lead' } },
          }),
        ),
      ).toEqual([]);
    });

    it('should match attribute presence and absence', () => {
      expect(
        refsOf(
          select(parse(unresolved), {
            node: 'state:question',
            where: { resolvedAt: { exists: false } },
          }),
        ),
      ).toEqual(['q-1']);
      expect(
        refsOf(select(parse(stream), { where: { reason: { exists: true } } })),
      ).toEqual(['task-JSN']);
    });

    it('should negate a condition, including for nodes without the attribute', () => {
      expect(
        refsOf(
          select(parse(stream), {
            node: ['state:task', 'state:note'],
            where: { status: { not: 'done' } },
          }),
        ),
      ).toEqual(['task-JSN', 'note-zod-only']);
    });

    it('should never match an absent attribute by equality, even to null', () => {
      expect(
        select(parse(stream), { node: 'state:task', where: { reason: null } }),
      ).toEqual([]);
    });

    it('should require every condition to hold', () => {
      expect(
        refsOf(
          select(parse(history), {
            where: { topic: 'scope', atPrecision: 'day' },
          }),
        ),
      ).toEqual(['direction-1']);
    });

    it('should test inline annotation attributes like block attributes', () => {
      expect(refsOf(select(parse(prose), { where: { role: 'lead' } }))).toEqual(
        ['alice', 'cara'],
      );
      expect(refsOf(select(parse(prose), { where: { urgent: true } }))).toEqual(
        ['topic'],
      );
    });
  });

  describe('scopes', () => {
    it('should keep only matches at or under a scope query', () => {
      expect(
        refsOf(
          select(parse(prose), {
            node: 'notion:person',
            within: { ref: 'box' },
          }),
        ),
      ).toEqual(['cara']);
    });

    it('should include the scope node and all its descendants', () => {
      expect(
        typesOf(select(parse(unresolved), { within: { ref: 'q-1' } })),
      ).toEqual(['state:question']);
      expect(
        typesOf(select(parse(stream), { within: { ref: 'note-zod-only' } })),
      ).toEqual(['state:note', 'common:paragraph', 'common:text']);
    });
  });

  describe('axes', () => {
    it('should return the parent of each match once', () => {
      expect(
        typesOf(
          select(parse(prose), { node: 'notion:person', axis: 'parent' }),
        ),
      ).toEqual(['common:paragraph', 'common:paragraph']);
    });

    it('should return the children of each match', () => {
      expect(
        typesOf(select(parse(prose), { ref: 'box', axis: 'children' })),
      ).toEqual(['common:paragraph']);
    });

    it('should return the siblings of each match without the match itself', () => {
      expect(
        typesOf(select(parse(unresolved), { ref: 'q-1', axis: 'siblings' })),
      ).toEqual(['common:heading', 'state:question']);
      expect(
        refsOf(
          select(parse(unresolved), {
            node: 'state:question',
            axis: 'siblings',
          }),
        ),
      ).toEqual([undefined, 'q-1', 'q-2']);
    });

    it('should merge several axes in document order', () => {
      expect(
        select(parse(prose), { ref: 'bob', axis: ['siblings', 'parent'] }).map(
          ({ path }) => path,
        ),
      ).toEqual([
        ['children', 1],
        ['children', 1, 'children', 0],
        ['children', 1, 'children', 1],
        ['children', 1, 'children', 2],
        ['children', 1, 'children', 4],
        ['children', 1, 'children', 5],
        ['children', 1, 'children', 6],
      ]);
    });

    it('should scope by the neighbours a sub-query returns', () => {
      expect(
        refsOf(
          select(parse(prose), {
            node: 'notion:person',
            within: { ref: 'cara', axis: 'parent' },
          }),
        ),
      ).toEqual(['cara']);
    });

    it('should return no neighbours of the root', () => {
      expect(
        select(parse(unresolved), { node: 'state:unresolved', axis: 'parent' }),
      ).toEqual([]);
      expect(
        select(parse(unresolved), {
          node: 'state:unresolved',
          axis: 'siblings',
        }),
      ).toEqual([]);
    });
  });

  describe('malformed queries', () => {
    it.each<{ shape: string; query: unknown }>([
      { shape: 'a non-object query', query: 'state:task' },
      { shape: 'an array query', query: [] },
      { shape: 'an unknown field', query: { type: 'x:y' } },
      { shape: 'an unqualified node selector', query: { node: 'task' } },
      {
        shape: 'a malformed selector in a list',
        query: { node: ['state:task', 1] },
      },
      { shape: 'a non-string reference', query: { ref: 1 } },
      { shape: 'a nested reference list', query: { ref: [['a']] } },
      { shape: 'a non-string row', query: { row: true } },
      {
        shape: 'a nested section list',
        query: { section: [['Plan', 'Tasks']] },
      },
      { shape: 'an empty heading path', query: { section: { path: [] } } },
      {
        shape: 'a heading path with extra fields',
        query: { section: { path: ['a'], depth: 2 } },
      },
      { shape: 'a non-string heading', query: { section: { path: [1] } } },
      { shape: 'an unknown axis', query: { axis: 'next' } },
      {
        shape: 'an unknown axis in a list',
        query: { axis: ['parent', 'next'] },
      },
      { shape: 'a span without an end', query: { span: { from: 'a' } } },
      {
        shape: 'a span with extra fields',
        query: { span: { from: 'a', to: 'b', by: 1 } },
      },
      { shape: 'a non-object span', query: { span: 'a..b' } },
      { shape: 'non-mapping conditions', query: { where: 'status' } },
      { shape: 'an array condition', query: { where: { tags: ['x', 'y'] } } },
      { shape: 'an empty condition', query: { where: { tags: {} } } },
      {
        shape: 'two operators',
        query: { where: { tags: { equals: 1, in: [1] } } },
      },
      { shape: 'an unknown operator', query: { where: { tags: { has: 1 } } } },
      { shape: 'a non-array any-of', query: { where: { tags: { in: 'x' } } } },
      {
        shape: 'a non-boolean presence',
        query: { where: { tags: { exists: 'yes' } } },
      },
      {
        shape: 'an undefined equality',
        query: { where: { tags: { equals: undefined } } },
      },
      {
        shape: 'an undefined condition',
        query: { where: { missing: undefined } },
      },
      {
        shape: 'a malformed negation',
        query: { where: { tags: { not: {} } } },
      },
      { shape: 'a malformed scope', query: { within: { type: 'x:y' } } },
    ])('should reject $shape', ({ query }) => {
      expect(() => select(parse(stream), query as NodeQuery)).toThrow(
        TypeError,
      );
    });
  });

  describe('documents', () => {
    it('should return every node in document order for an empty query', () => {
      expect(select(parse('Hello'), {})).toEqual([
        expect.objectContaining({ path: [] }),
        expect.objectContaining({ path: ['children', 0] }),
        expect.objectContaining({ path: ['children', 0, 'children', 0] }),
      ]);
    });

    it('should select from a plain tree and omit ranges it lacks', () => {
      expect(
        select(
          {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                ref: 'intro',
                children: [{ type: 'text', value: 'Hello' }],
              },
            ],
          },
          { ref: 'intro' },
        ),
      ).toStrictEqual([
        {
          node: {
            type: 'paragraph',
            ref: 'intro',
            children: [{ type: 'text', value: 'Hello' }],
          },
          path: ['children', 0],
          references: [],
        },
      ]);
    });

    it('should index a node object reused at several places once per place', () => {
      const shared = { type: 'text', value: 'x' } as const;
      const tree: MdcxRoot = {
        type: 'root',
        children: [
          { type: 'paragraph', ref: 'p1', children: [shared] },
          { type: 'paragraph', ref: 'p2', children: [shared] },
        ],
      };

      expect(
        select(tree, { within: { ref: 'p2' } }).map(({ path }) => path),
      ).toEqual([
        ['children', 1],
        ['children', 1, 'children', 0],
      ]);
      expect(
        select(tree, { node: 'common:text', axis: 'parent' }).map(
          ({ node }) => node.ref,
        ),
      ).toEqual(['p1', 'p2']);
    });

    it('should keep source ranges across a JSON round trip', () => {
      const document = parse(stream);

      expect(
        select(Mdcx.fromJson(document.json()), { node: 'state:task' }),
      ).toEqual(select(document, { node: 'state:task' }));
    });
  });
});
