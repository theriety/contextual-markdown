import { describe, expect, it } from 'vitest';

import { diff } from '#diff';

import type { MdcxRoot } from '#types/ast';

describe('fn:diff', () => {
  it('should report a removed subtree once and preserve a newly added root attribute', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'blockquote',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', value: 'Removed subtree' }],
            },
          ],
        },
      ],
    };
    const target: MdcxRoot = {
      type: 'root',
      attributes: { author: 'A' },
      children: [],
    };
    expect(diff(source, target).summary).toEqual({
      inserts: 0,
      deletes: 1,
      updates: 1,
      moves: 0,
    });
    expect(diff(source, target).operations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'delete',
          sourcePath: ['children', 0],
          node: source.children.at(0),
        }),
        expect.objectContaining({
          type: 'update',
          sourcePath: [],
          targetPath: [],
          from: {},
          to: { attributes: { author: 'A' } },
        }),
      ]),
    );
  });

  it('should match identical text before positional fallback when attributes change', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: ['A', 'B', 'C', 'D'].map((value) => ({
        type: 'paragraph',
        attributes: { status: 'draft' },
        children: [{ type: 'text', value }],
      })),
    };
    const target: MdcxRoot = {
      type: 'root',
      children: ['D', 'B', 'A', 'C'].map((value) => ({
        type: 'paragraph',
        attributes: { status: 'ready' },
        children: [{ type: 'text', value }],
      })),
    };
    const result = diff(source, target);
    expect(result.summary).toEqual({
      inserts: 0,
      deletes: 0,
      updates: 4,
      moves: 2,
    });
    expect(
      result.operations
        .filter((operation) => operation.type === 'update')
        .every((operation) => operation.sourcePath.length === 2),
    ).toBe(true);
  });

  it('should distinguish attribute removal from explicit null', () => {
    const source: MdcxRoot = {
      type: 'root',
      attributes: { enabled: false },
      children: [],
    };
    const target: MdcxRoot = {
      type: 'root',
      attributes: { enabled: null },
      children: [],
    };
    expect(diff(source, target).operations).toEqual([
      expect.objectContaining({
        type: 'update',
        from: { attributes: { enabled: false } },
        to: { attributes: { enabled: null } },
      }),
    ]);
    expect(diff(target, { type: 'root', children: [] }).operations).toEqual([
      expect.objectContaining({
        type: 'update',
        from: { attributes: { enabled: null } },
        to: {},
      }),
    ]);
  });

  it('should treat attribute children as semantic JSON rather than structural descendants', () => {
    const source: MdcxRoot = {
      type: 'root',
      attributes: {
        children: [{ type: 'text', ref: 'fake', value: 'before' }],
      },
      children: [],
    };
    const target: MdcxRoot = {
      type: 'root',
      attributes: { children: [{ type: 'text', ref: 'fake', value: 'after' }] },
      children: [],
    };
    expect(diff(source, target).operations).toEqual([
      {
        type: 'update',
        sourcePath: [],
        targetPath: [],
        old: source,
        new: target,
        from: { attributes: source.attributes },
        to: { attributes: target.attributes },
      },
    ]);
  });

  it('should neither mutate snapshots nor assign references to anonymous nodes', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: 'before' }] },
      ],
    };
    const target: MdcxRoot = {
      type: 'root',
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: 'after' }] },
      ],
    };
    const original = structuredClone({ source, target });
    const result = diff(source, target);
    expect({ source, target }).toEqual(original);
    expect({ source: result.sourceAst, target: result.targetAst }).toEqual(
      original,
    );
    expect(result.operations).toEqual([
      expect.objectContaining({
        type: 'delete',
        sourcePath: ['children', 0],
        node: source.children.at(0),
      }),
      expect.objectContaining({
        type: 'insert',
        targetPath: ['children', 0],
        node: target.children.at(0),
      }),
    ]);
  });
});
