import { describe, expect, it } from 'vitest';

import { projectAlternativeText } from '#syntax/inline/projection';

describe('fn:projectAlternativeText', () => {
  it.each(['a\\\nb', 'a  \nb'])(
    'should preserve a native hard line break in alternative text %j',
    (source) => {
      expect(projectAlternativeText({ source })).toBe('a\nb');
    },
  );
});
