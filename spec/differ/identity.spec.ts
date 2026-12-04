import { describe, expect, it } from 'vitest';

import { diff } from '#diff';

import type { MdcxRoot } from '#types/ast';

describe('fn:diff', () => {
  it('should ignore split text beneath an unchanged subtree beside an edited block', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: 'ab' }] },
        {
          type: 'heading',
          depth: 1,
          children: [{ type: 'text', value: 'before' }],
        },
      ],
    };
    const target: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'text', value: 'a' },
            { type: 'text', value: 'b' },
          ],
        },
        {
          type: 'heading',
          depth: 1,
          children: [{ type: 'text', value: 'after' }],
        },
      ],
    };
    expect(diff(source, target).operations).toEqual([
      expect.objectContaining({
        type: 'delete',
        sourcePath: ['children', 1],
        node: source.children.at(1),
      }),
      expect.objectContaining({
        type: 'insert',
        targetPath: ['children', 1],
        node: target.children.at(1),
      }),
    ]);
  });

  it('should preserve identity across document classification edits', () => {
    const source: MdcxRoot<string> = {
      type: 'page',
      kind: 'notion',
      form: 'document',
      ref: 'doc',
      children: [],
    };
    const target: MdcxRoot<string> = { ...source, type: 'database' };
    expect(diff(source, target).operations).toEqual([
      {
        type: 'update',
        identity: ['notion', 'doc'],
        sourcePath: [],
        targetPath: [],
        old: source,
        new: target,
        from: { type: 'page' },
        to: { type: 'database' },
      },
    ]);
  });

  it('should distinguish equal references belonging to different namespaces', () => {
    const source: MdcxRoot<string> = {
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
    const target: MdcxRoot<string> = {
      type: 'root',
      children: [
        {
          type: 'note',
          kind: 'custom',
          form: 'block',
          ref: 'same',
          children: [],
        },
      ],
    };
    expect(diff(source, target).summary).toEqual({
      inserts: 1,
      deletes: 1,
      updates: 0,
      moves: 0,
    });
  });

  it('should treat omitted common and explicit common as identical', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          ref: 'p',
          children: [{ type: 'text', value: 'Text' }],
        },
      ],
    };
    const target: MdcxRoot = {
      type: 'root',
      kind: 'common',
      children: [
        {
          type: 'paragraph',
          kind: 'common',
          ref: 'p',
          attributes: {},
          children: [{ type: 'text', value: 'Text' }],
        },
      ],
    };
    expect(diff(source, target).operations).toEqual([]);
  });
});
