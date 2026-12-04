import { describe, expect, it } from 'vitest';

import { diff } from '#diff';

import type { MdcxRoot } from '#types/ast';

describe('fn:diff', () => {
  it('should finish large ambiguous sibling edits with deterministic bounded fallback', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: Array.from({ length: 150 }, (_, index) => ({
        type: 'paragraph',
        children: [{ type: 'text', value: `old ${index}` }],
      })),
    };
    const target: MdcxRoot = {
      type: 'root',
      children: Array.from({ length: 150 }, (_, index) => ({
        type: 'paragraph',
        children: [{ type: 'text', value: `new ${index}` }],
      })),
    };
    const result = diff(source, target);
    expect(result.summary.inserts).toBeGreaterThan(0);
    expect(result.summary.deletes).toBe(result.summary.inserts);
    expect(result.summary.updates).toBeGreaterThan(0);
    expect(result.summary.updates + result.summary.inserts).toBe(150);
    expect(diff(source, target)).toEqual(result);
  });

  it('should traverse table headers and body cells through the same children axis', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'table',
          align: ['left'],
          children: [
            {
              type: 'tableRow',
              children: [
                {
                  type: 'tableCell',
                  children: [{ type: 'text', value: 'Header' }],
                },
              ],
            },
            {
              type: 'tableRow',
              children: [
                {
                  type: 'tableCell',
                  children: [{ type: 'text', value: 'Before' }],
                },
              ],
            },
          ],
        },
      ],
    };
    const target = structuredClone(source);
    const table = target.children.at(0);

    if (table?.type !== 'table' || table.kind) {
      throw new Error('Expected native table fixture');
    }

    table.children[1] = {
      type: 'tableRow',
      children: [
        { type: 'tableCell', children: [{ type: 'text', value: 'After' }] },
      ],
    };
    expect(diff(source, target).operations).toEqual([
      expect.objectContaining({
        type: 'update',
        sourcePath: [
          'children',
          0,
          'children',
          1,
          'children',
          0,
          'children',
          0,
        ],
        targetPath: [
          'children',
          0,
          'children',
          1,
          'children',
          0,
          'children',
          0,
        ],
        from: { value: 'Before' },
        to: { value: 'After' },
      }),
    ]);
  });

  it('should reject cyclic caller trees before matching', () => {
    const cyclic: MdcxRoot = { type: 'root', children: [] };
    const quote = { type: 'blockquote' as const, children: cyclic.children };
    cyclic.children.push(quote);
    expect(() => diff(cyclic, { type: 'root', children: [] })).toThrow();
  });

  it('should keep document identity matching separate from content identity', () => {
    const source: MdcxRoot<string> = {
      type: 'page',
      kind: 'notion',
      form: 'document',
      ref: 'same',
      children: [],
    };
    const target: MdcxRoot<string> = {
      type: 'root',
      children: [
        {
          type: 'note',
          kind: 'notion',
          form: 'block',
          ref: 'same',
          children: [],
        },
      ],
    };
    expect(
      diff(source, target).operations.some(
        (operation) =>
          operation.type === 'move' ||
          (operation.type === 'update' &&
            operation.sourcePath.length !== operation.targetPath.length),
      ),
    ).toBe(false);
  });
});
