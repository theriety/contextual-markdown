import { describe, expect, it } from 'vitest';

import { diff } from '#diff';
import { matchTrees } from '#differ/matcher';

import type { MdcxRoot } from '#types/ast';

describe('fn:matchTrees', () => {
  it('should preserve application form boundaries when inferring a missing reference', () => {
    const source: MdcxRoot<string> = {
      type: 'root',
      children: [
        {
          type: 'note',
          kind: 'custom',
          form: 'block',
          ref: 'note',
          children: [paragraph('Content')],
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
          children: [paragraph('Content')],
        },
      ],
    };

    expect(diff(source, target).summary).toEqual({
      inserts: 0,
      deletes: 0,
      updates: 1,
      moves: 0,
    });
  });

  it('should skip incompatible child types before selecting a similar scoped child', () => {
    const source = document({
      type: 'blockquote',
      ref: 'container',
      children: [
        {
          type: 'heading',
          depth: 1,
          children: [{ type: 'text', value: 'Heading' }],
        },
        paragraph('Paragraph content'),
      ],
    });
    const target = document({
      type: 'blockquote',
      ref: 'container',
      children: [paragraph('Paragraph content edited')],
    });
    const matches = matchTrees(source, target);
    const paragraphEntry = matches.source.find(
      (entry) => entry.node.type === 'paragraph',
    );

    expect(paragraphEntry).toBeDefined();
    expect(paragraphEntry && matches.forward.get(paragraphEntry)?.path).toEqual(
      ['children', 0, 'children', 0],
    );
    expect(diff(source, target).summary.deletes).toBe(1);
  });
  it('should charge incompatible root candidates against the fallback comparison budget', () => {
    const source: MdcxRoot = {
      type: 'root',
      children: [
        ...Array.from({ length: 10_000 }, () => ({
          type: 'heading' as const,
          depth: 1 as const,
          children: [{ type: 'text' as const, value: 'Heading' }],
        })),
        paragraph('Candidate'),
      ],
    };
    const target = document(paragraph('Candidate'));

    expect(topLevelPairs(source, target)).toEqual([]);
  });
  it.each([
    ['The paragraph content edited', 1],
    ['The paragraph content', 0],
  ])(
    'should rank referenced content candidates for %s with stable ties',
    (second, expected) => {
      const source = document(
        paragraph('The paragraph content', 'first'),
        paragraph(second, 'second'),
      );
      const target = document(paragraph(second));

      expect(topLevelPairs(source, target)).toEqual([[expected, 0]]);
    },
  );

  it('should continue content inference when several candidates follow the previous match', () => {
    const source = document(
      paragraph('First content', 'first'),
      paragraph('Second content', 'second'),
      paragraph('Third content', 'third'),
    );
    const target = document(
      paragraph('First content'),
      paragraph('Second content'),
      paragraph('Third content'),
    );

    expect(topLevelPairs(source, target)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
  });

  it('should retain contextual inference after the text comparison budget expires', () => {
    const source = document(
      {
        type: 'blockquote',
        ref: 'container',
        children: Array.from({ length: 150 }, (_, index) =>
          paragraph(`old ${index}`),
        ),
      },
      paragraph('Candidate content', 'candidate'),
    );
    const target = document(
      {
        type: 'blockquote',
        ref: 'container',
        children: Array.from({ length: 150 }, (_, index) =>
          paragraph(`new ${index}`, `new-child-${index}`),
        ),
      },
      paragraph('Candidate content'),
    );

    expect(topLevelPairs(source, target)).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it('should charge reordered exact children before fallback for changed references', () => {
    const childCount = 141;
    const source = document(
      {
        type: 'blockquote',
        ref: 'container',
        children: Array.from({ length: childCount }, (_, index) =>
          paragraph(`Child ${index}`),
        ),
      },
      paragraph('Remote candidate', 'old-candidate'),
    );
    const target = document(
      {
        type: 'blockquote',
        ref: 'container',
        children: Array.from({ length: childCount }, (_, index) =>
          paragraph(`Child ${childCount - index - 1}`),
        ),
      },
      paragraph('Remote candidate', 'new-candidate'),
    );
    const matches = matchTrees(source, target);
    const candidate = matches.source.find(
      (entry) => entry.node.ref === 'old-candidate',
    );
    const replacement = matches.target.find(
      (entry) => entry.node.ref === 'new-candidate',
    );

    expect(candidate).toBeDefined();
    expect(replacement).toBeDefined();
    expect(candidate && matches.forward.has(candidate)).toBe(false);
    expect(replacement && matches.reverse.has(replacement)).toBe(false);
  });
  it('should infer the sole candidate before a following reference anchor', () => {
    const source = document(
      paragraph('Candidate', 'candidate'),
      paragraph('Anchor', 'anchor'),
    );
    const target = document(
      paragraph('Candidate'),
      paragraph('Anchor', 'anchor'),
    );

    expect(topLevelPairs(source, target)).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it('should use structural similarity for a sole moderately edited candidate', () => {
    expect(
      topLevelPairs(
        document(paragraph('abcdefgh', 'candidate')),
        document(paragraph('abcdefxy')),
      ),
    ).toEqual([[0, 0]]);
  });

  it('should infer an empty native block without assigning its missing reference', () => {
    const target = document({ type: 'thematicBreak' });

    expect(
      topLevelPairs(document({ type: 'thematicBreak', ref: 'rule' }), target),
    ).toEqual([[0, 0]]);
    expect(target.children.at(0)).toEqual({ type: 'thematicBreak' });
  });

  it('should break ambiguous contextual inference ties in source order', () => {
    const source = document(
      paragraph('abc', 'first'),
      paragraph('def', 'second'),
    );
    const target = document(paragraph('xyz'), paragraph('uvw'));

    expect(topLevelPairs(source, target)).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it('should infer a changed block classification from matching surrounding context', () => {
    const source = document({
      type: 'heading',
      depth: 1,
      ref: 'candidate',
      children: [{ type: 'text', value: 'abc' }],
    });
    const target = document(paragraph('xyz'));

    expect(topLevelPairs(source, target)).toEqual([[0, 0]]);
  });

  it('should reject changed classification when a move also changes structural depth', () => {
    const source = document({
      type: 'blockquote',
      ref: 'container',
      children: [
        {
          type: 'heading',
          depth: 1,
          ref: 'candidate',
          children: [{ type: 'text', value: 'abc' }],
        },
      ],
    });
    const target = document(
      { type: 'blockquote', ref: 'container', children: [] },
      paragraph('xyz'),
    );

    expect(diff(source, target).summary).toEqual({
      inserts: 1,
      deletes: 1,
      updates: 0,
      moves: 0,
    });
  });
  it.each([
    ['old-ref', undefined],
    [undefined, 'new-ref'],
    ['old-ref', 'new-ref'],
  ])(
    'should pair similar content with references %s and %s',
    (oldRef, newRef) => {
      const source = document(
        paragraph('The original paragraph content', oldRef),
      );
      const target = document(
        paragraph('The original paragraph content edited', newRef),
      );
      const sourceSnapshot = structuredClone(source);
      const targetSnapshot = structuredClone(target);
      const result = diff(source, target);

      expect(topLevelPairs(source, target)).toEqual([[0, 0]]);
      expect(result.summary.inserts).toBe(0);
      expect(result.summary.deletes).toBe(0);
      expect(result.sourceAst).toBe(source);
      expect(result.targetAst).toBe(target);
      expect(source).toEqual(sourceSnapshot);
      expect(target).toEqual(targetSnapshot);
      expect(result.operations).toContainEqual(
        expect.objectContaining({
          type: 'update',
          sourcePath: ['children', 0],
          targetPath: ['children', 0],
          old: source.children.at(0),
          new: target.children.at(0),
        }),
      );
    },
  );

  it('should retain inference candidates after a matched sibling gap', () => {
    const source = document(
      paragraph('Anchor', 'anchor'),
      paragraph('First candidate', 'first'),
      paragraph('Second candidate', 'second'),
    );
    const target = document(
      paragraph('Anchor', 'anchor'),
      paragraph('First candidate'),
      paragraph('Second candidate'),
    );

    expect(topLevelPairs(source, target)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
  });

  it('should reserve explicit identity before matching duplicate anonymous content', () => {
    const source = document(paragraph('Same', 'anchor'), paragraph('Same'));
    const target = document(paragraph('Same'), paragraph('Same', 'anchor'));

    expect(topLevelPairs(source, target)).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it('should consume duplicate anonymous candidates once in positional order', () => {
    const source = document(paragraph('Same'), paragraph('Same'));
    const target = document(
      paragraph('Same'),
      paragraph('Same'),
      paragraph('Same'),
    );

    expect(topLevelPairs(source, target)).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(diff(source, target).summary).toEqual({
      inserts: 1,
      deletes: 0,
      updates: 0,
      moves: 0,
    });
  });

  it('should prefer content similarity over position for reordered edited siblings', () => {
    const source = document(
      paragraph('Red apples grow on trees'),
      paragraph('Blue whales swim in oceans'),
    );
    const target = document(
      paragraph('Blue whales swim in deep oceans'),
      paragraph('Red apples grow on tall trees'),
    );

    expect(topLevelPairs(source, target)).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it('should leave unrelated anonymous root blocks unmatched', () => {
    const source = document(paragraph('abc'));
    const target = document(paragraph('xyz'));

    expect(topLevelPairs(source, target)).toEqual([]);
    expect(diff(source, target).summary).toEqual({
      inserts: 1,
      deletes: 1,
      updates: 0,
      moves: 0,
    });
  });

  it('should reject unrelated content when both explicit references differ', () => {
    expect(
      topLevelPairs(
        document(paragraph('abc', 'old')),
        document(paragraph('xyz', 'new')),
      ),
    ).toEqual([]);
  });

  it('should share the comparison budget between nested matching and later inference', () => {
    const childCount = 141;
    const source = document(
      {
        type: 'blockquote',
        ref: 'shared-parent',
        children: Array.from({ length: childCount }, (_, index) =>
          paragraph(`Child ${index}`),
        ),
      },
      {
        type: 'blockquote',
        children: [
          paragraph('Inference candidate', 'candidate'),
          paragraph('Source sibling'),
        ],
      },
    );
    const target = document(
      {
        type: 'blockquote',
        ref: 'shared-parent',
        children: Array.from({ length: childCount }, (_, index) =>
          paragraph(`Child ${childCount - index - 1}`),
        ),
      },
      paragraph('Inference candidate'),
    );
    const matches = matchTrees(source, target);
    const candidate = matches.source.find(
      (entry) => entry.node.ref === 'candidate',
    );
    const inferred = matches.target.find(
      (entry) => JSON.stringify(entry.path) === JSON.stringify(['children', 1]),
    );

    expect(candidate).toBeDefined();
    expect(inferred).toBeDefined();
    expect(candidate && matches.forward.has(candidate)).toBe(false);
    expect(inferred && matches.reverse.has(inferred)).toBe(false);
  });

  it('should stop pairing edited container children when comparisons are exhausted', () => {
    const source = document({
      type: 'blockquote',
      ref: 'container',
      children: Array.from({ length: 150 }, (_, index) =>
        paragraph(`old ${index}`),
      ),
    });
    const target = document({
      type: 'blockquote',
      ref: 'container',
      children: Array.from({ length: 150 }, (_, index) =>
        paragraph(`new ${index}`),
      ),
    });
    const matches = matchTrees(source, target);
    const last = matches.target.find(
      (entry) =>
        JSON.stringify(entry.path) ===
        JSON.stringify(['children', 0, 'children', 149]),
    );

    expect(last).toBeDefined();
    expect(last && matches.reverse.has(last)).toBe(false);
    expect(diff(source, target).summary.inserts).toBeGreaterThan(0);
  });

  it('should retain scoped removal and insertion when a moved block loses its reference', () => {
    const source = document(
      {
        type: 'blockquote',
        ref: 'left',
        children: [paragraph('Moved paragraph content', 'block')],
      },
      { type: 'blockquote', ref: 'right', children: [] },
    );
    const target = document(
      { type: 'blockquote', ref: 'left', children: [] },
      {
        type: 'blockquote',
        ref: 'right',
        children: [paragraph('Moved paragraph content')],
      },
    );
    const matches = matchTrees(source, target);
    const block = matches.source.find((entry) => entry.node.ref === 'block');

    expect(block).toBeDefined();
    expect(block && matches.forward.has(block)).toBe(false);
    expect(diff(source, target).summary).toEqual({
      inserts: 1,
      deletes: 1,
      updates: 0,
      moves: 0,
    });
    expect(target.children.at(1)).toEqual({
      type: 'blockquote',
      ref: 'right',
      children: [paragraph('Moved paragraph content')],
    });
  });

  it('should pair edited anonymous descendants inside an identified moved container', () => {
    const source = document(
      { type: 'blockquote', ref: 'container', children: [paragraph('abc')] },
      { type: 'blockquote', ref: 'destination', children: [] },
    );
    const target = document({
      type: 'blockquote',
      ref: 'destination',
      children: [
        {
          type: 'blockquote',
          ref: 'container',
          children: [paragraph('xyz')],
        },
      ],
    });
    const matches = matchTrees(source, target);
    const child = matches.source.find(
      (entry) =>
        JSON.stringify(entry.path) ===
        JSON.stringify(['children', 0, 'children', 0]),
    );

    expect(child).toBeDefined();
    expect(child && matches.forward.get(child)?.path).toEqual([
      'children',
      0,
      'children',
      0,
      'children',
      0,
    ]);
    expect(diff(source, target).operations).toContainEqual(
      expect.objectContaining({
        type: 'move',
        identity: ['common', 'container'],
        sourcePath: ['children', 0],
        targetPath: ['children', 0, 'children', 0],
      }),
    );
  });
});

/**
 * builds a native paragraph with optional persistent identity
 * @param value paragraph text
 * @param ref explicit reference
 * @returns native block fixture
 */
function paragraph(value: string, ref?: string): MdcxRoot['children'][number] {
  return {
    type: 'paragraph',
    ...(ref && { ref }),
    children: [{ type: 'text', value }],
  };
}

/**
 * wraps native blocks in a document
 * @param children native blocks
 * @returns document fixture
 */
function document(...children: MdcxRoot['children']): MdcxRoot {
  return { type: 'root', children };
}

/**
 * projects top-level occurrence pairs in source order
 * @param source original document
 * @param target edited document
 * @returns source and target sibling indexes
 */
function topLevelPairs(source: MdcxRoot, target: MdcxRoot): unknown[] {
  const matches = matchTrees(source, target);

  return matches.source.flatMap((entry) => {
    const paired = matches.forward.get(entry);

    return entry.path.length === 2 && paired
      ? [[entry.path[1], paired.path[1]]]
      : [];
  });
}
