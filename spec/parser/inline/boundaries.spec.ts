import { describe, expect, it } from 'vitest';

import { parseInlineContent } from '#parse';

describe('inline syntax boundaries', () => {
  it.each(['<a @x>', '<a x="unfinished>', '<a x=>', '<!DOCTYPE unfinished'])(
    'should preserve malformed HTML as literal phrasing: %s',
    (source) => {
      expect(parseInlineContent(source)).toMatchObject([
        { type: 'text', value: source },
      ]);
    },
  );

  it.each([
    ':common:note[x]',
    ':[:note[x]]',
    ':[:[x]#inner]#outer',
    ':note[x]{open: true',
  ])('should reject an invalid committed annotation: %s', (source) => {
    expect(() => parseInlineContent(source)).toThrow(
      expect.objectContaining({ code: 'MDCX_SYNTAX_INVALID' }),
    );
  });
});
