import { describe, expect, it } from 'vitest';

import { diff } from '#diff';

import type { MdcxRoot } from '#types/ast';

describe('fn:diff', () => {
  it('should report snapshot paths when reordering referenced siblings and editing one', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          ref: 'A',
          attributes: { status: 'draft', obsolete: true },
          children: [],
        },
        { type: 'paragraph', ref: 'B', children: [] },
      ],
    };
    const target: MdcxRoot = {
      type: 'root',
      children: [
        { type: 'paragraph', ref: 'B', children: [] },
        {
          type: 'paragraph',
          ref: 'A',
          attributes: { status: 'ready' },
          children: [],
        },
      ],
    };
    const result = diff(source, target);
    expect(result.summary).toEqual({
      inserts: 0,
      deletes: 0,
      updates: 1,
      moves: 1,
    });
    expect(result.operations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'update',
          identity: ['common', 'A'],
          sourcePath: ['children', 0],
          targetPath: ['children', 1],
          from: { attributes: { status: 'draft', obsolete: true } },
          to: { attributes: { status: 'ready' } },
        }),
      ]),
    );
    const move = result.operations.find(
      (operation) => operation.type === 'move',
    );
    expect(move).toEqual(
      expect.objectContaining({
        sourcePath: expect.any(Array),
        targetPath: expect.any(Array),
      }),
    );

    if (move?.type !== 'move') {
      return;
    }

    expect(source.children[Number(move.sourcePath[1])]).toBe(move.old);
    expect(target.children[Number(move.targetPath[1])]).toBe(move.new);
  });

  it('should suppress moves caused only by deletion of a preceding sibling', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: ['A', 'B', 'C'].map((ref) => ({
        type: 'paragraph',
        ref,
        children: [],
      })),
    };
    const target: MdcxRoot = {
      type: 'root',
      children: source.children.filter((node) => node.ref !== 'B'),
    };
    expect(diff(source, target).summary).toEqual({
      inserts: 0,
      deletes: 1,
      updates: 0,
      moves: 0,
    });
    expect(diff(source, target).operations).toEqual([
      expect.objectContaining({
        type: 'delete',
        sourcePath: ['children', 1],
        identity: ['common', 'B'],
      }),
    ]);
  });

  it('should match edited anonymous siblings by content across reordering', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [{ type: 'text', value: 'Alpha apple orchard' }],
        },
        {
          type: 'paragraph',
          children: [{ type: 'text', value: 'Beta banana garden' }],
        },
      ],
    };
    const target: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [{ type: 'text', value: 'Beta banana garden today' }],
        },
        {
          type: 'paragraph',
          children: [{ type: 'text', value: 'Alpha apple orchard today' }],
        },
      ],
    };
    const result = diff(source, target);
    expect(result.summary).toEqual({
      inserts: 0,
      deletes: 0,
      updates: 2,
      moves: 1,
    });
    expect(
      result.operations
        .filter((operation) => operation.type === 'update')
        .map((operation) => [operation.sourcePath, operation.targetPath]),
    ).toEqual([
      [
        ['children', 0, 'children', 0],
        ['children', 1, 'children', 0],
      ],
      [
        ['children', 1, 'children', 0],
        ['children', 0, 'children', 0],
      ],
    ]);
  });

  it('should keep identity when an inline construct becomes a block at a new path', () => {
    const source: MdcxRoot<string> = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'note',
              kind: 'notion',
              form: 'inline',
              ref: 'moving',
              children: [],
            },
          ],
        },
      ],
    };
    const target: MdcxRoot<string> = {
      type: 'root',
      children: [
        {
          type: 'note',
          kind: 'notion',
          form: 'block',
          ref: 'moving',
          children: [],
        },
      ],
    };
    const operations = diff(source, target).operations;
    expect(operations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'move',
          identity: ['notion', 'moving'],
          sourcePath: ['children', 0, 'children', 0],
          targetPath: ['children', 0],
        }),
        expect.objectContaining({
          type: 'update',
          identity: ['notion', 'moving'],
          sourcePath: ['children', 0, 'children', 0],
          targetPath: ['children', 0],
          from: { form: 'inline' },
          to: { form: 'block' },
        }),
      ]),
    );
    expect(
      operations
        .filter((operation) => operation.identity?.[1] === 'moving')
        .map((operation) => operation.type)
        .sort(),
    ).toEqual(['move', 'update']);
  });

  it('should not report moves when insertion merely shifts stable siblings', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          ref: 'stable',
          children: [{ type: 'text', value: 'stable' }],
        },
      ],
    };
    const target: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          ref: 'new',
          children: [{ type: 'text', value: 'new' }],
        },
        ...source.children,
      ],
    };
    expect(diff(source, target).summary).toEqual({
      inserts: 1,
      deletes: 0,
      updates: 0,
      moves: 0,
    });
  });
});
