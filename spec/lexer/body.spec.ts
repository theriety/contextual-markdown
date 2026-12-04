import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { normalize } from '#tree';

const paragraph = (value: string): object => ({
  type: 'paragraph',
  children: [{ type: 'text', value }],
});

describe('annotation bodies', () => {
  it('should consume an aligned closer after blank lines following an adjacent target', () => {
    const source = ':: common: #p\nBody\n\n;; #p\nAfter';

    const tree = parse(source).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [{ ...paragraph('Body'), ref: 'p' }, paragraph('After')],
    });
  });

  it('should keep whitespace-only lines inside an indented body as separators', () => {
    const tree = parse(':: custom:box\n  a\n  \n  b\n;;').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'box',
          kind: 'custom',
          form: 'block',
          children: [paragraph('a'), paragraph('b')],
        },
      ],
    });
  });
});
