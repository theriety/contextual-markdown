import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

describe('front matter', () => {
  it.each(['---', '---\n'])(
    'should reject an opening fence without a body or closer: %j',
    (source) => {
      expect(() => parse(source)).toThrow(
        expect.objectContaining({ code: 'MDCX_ANNOTATION_INVALID' }),
      );
    },
  );

  it('should accept quoted mapping keys as document attributes', () => {
    const tree = parse(
      '---\n"line\\nkey": first\n\'spaced key\': second\n---\nBody',
    ).json();

    expect(tree.attributes).toEqual({
      'line\nkey': 'first',
      'spaced key': 'second',
    });
  });

  it('should accept a quoted mapping key in inline attributes', () => {
    const tree = parse(':note[X]{"a b": 1}').json();

    expect(tree.children).toEqual([
      expect.objectContaining({
        type: 'paragraph',
        children: [
          expect.objectContaining({
            type: 'note',
            attributes: { 'a b': 1 },
          }),
        ],
      }),
    ]);
  });
});
