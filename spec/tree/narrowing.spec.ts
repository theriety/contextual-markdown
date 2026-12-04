import { describe, expect, expectTypeOf, it } from 'vitest';

import { isMarkdownShape, isNativeNode, validateTree } from '#tree';

import type { HeadingDepth } from '#types';

describe('ty:MdcxNode', () => {
  it('should narrow native headings before reading their depth', () => {
    const candidate: unknown = {
      type: 'root',
      children: [{ type: 'heading', depth: 2, children: [] }],
    };
    validateTree(candidate);
    const node = candidate.children.at(0);

    if (!node || !isNativeNode(node) || node.type !== 'heading') {
      throw new Error('Expected a native heading');
    }

    expectTypeOf(node.depth).toEqualTypeOf<HeadingDepth>();
    expect(node.depth).toBe(2);
  });

  it('should narrow a complete application Markdown shape without erasing its namespace', () => {
    const candidate: unknown = {
      type: 'root',
      children: [
        {
          type: 'heading',
          kind: 'notion',
          form: 'block',
          depth: 3,
          children: [],
        },
      ],
    };
    validateTree(candidate);
    const node = candidate.children.at(0);

    if (!node || !isMarkdownShape(node) || node.type !== 'heading') {
      throw new Error('Expected a Markdown-shaped heading');
    }

    expectTypeOf(node.depth).toEqualTypeOf<HeadingDepth>();
    expect(node.kind).toBe('notion');
  });
});
