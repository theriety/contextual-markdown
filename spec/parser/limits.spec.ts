import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

const createNestedSource = (depth: number): string =>
  Array.from(
    { length: depth },
    (_, index) => `${'  '.repeat(index)}:: custom:box`,
  ).join('\n');

describe('nesting budget', () => {
  it('should accept nested annotations just below the shared ceiling', () => {
    const tree = parse(createNestedSource(127)).json();

    expect(tree.children).toEqual([
      expect.objectContaining({ type: 'box', kind: 'custom', form: 'block' }),
    ]);
  });

  it('should reject nested annotations that reach the shared ceiling', () => {
    expect(() => parse(createNestedSource(128))).toThrow(
      expect.objectContaining({ code: 'MDCX_RESOURCE_LIMIT' }),
    );
  });
});
