import { describe, expect, it } from 'vitest';

import { parse } from '#index';
import { normalize, walk } from '#tree';

import examples from './spec.json';

describe('official corpus extension boundary accounting', () => {
  for (const { example, markdown } of examples) {
    it(`should preserve ordinary semantics for MDCX-CM-${example} [C32]`, () => {
      // Exact corpus collisions: 96 commits a nonmapping front-matter body;
      // 98 is an empty front-matter mapping instead of two thematic breaks.
      if (example === 96) {
        expect(() => parse(markdown)).toThrow(
          expect.objectContaining({ code: 'MDCX_ANNOTATION_INVALID' }),
        );

        return;
      }

      if (example === 98) {
        expect(normalize(parse(markdown).json())).toEqual({
          type: 'root',
          children: [],
        });

        return;
      }

      const expected = parse(markdown, { profile: 'commonmark' }).json();
      // HTML flow classification is the intentional MDCX default, while
      // unannotated inline HTML keeps the native Markdown namespace.
      walk(expected, ({ node, parent }) => {
        if (
          node.type === 'html' &&
          parent &&
          ['root', 'blockquote', 'listItem'].includes(parent.type)
        ) {
          Object.assign(node, { kind: 'html', form: 'block' });
        }
      });

      expect(normalize(parse(markdown).json())).toEqual(normalize(expected));
    });
  }
});
