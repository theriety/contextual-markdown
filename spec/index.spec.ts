import { describe, expect, it } from 'vitest';

import * as mdcx from '#index';

describe('mod:index', () => {
  it('should export only the document API and its errors at runtime', () => {
    expect(Object.keys(mdcx).sort()).toEqual([
      'Mdcx',
      'ParseError',
      'PatchError',
      'StringifyError',
      'ValidationError',
      'diff',
      'hash',
      'parse',
      'patch',
      'search',
      'select',
      'stringify',
    ]);
  });
});
