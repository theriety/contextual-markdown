import { describe, expect, it } from 'vitest';

import { projectAlternativeText } from '#syntax/inline/projection';

describe('fn:projectAlternativeText', () => {
  it('should flatten emphasis and strong emphasis to their text', () => {
    expect(projectAlternativeText({ source: '*a* and **b**' })).toBe('a and b');
  });

  it('should flatten an inline link to its label', () => {
    expect(projectAlternativeText({ source: 'see [the *docs*](/d)' })).toBe(
      'see the docs',
    );
  });

  it('should flatten a reference link only when its label is defined', () => {
    const source = '[label][ref]';

    expect(
      projectAlternativeText({ source, definitions: new Set(['ref']) }),
    ).toBe('label');
    expect(projectAlternativeText({ source })).toBe(source);
  });
});
