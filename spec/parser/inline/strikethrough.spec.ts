import { describe, expect, it } from 'vitest';

import { parseInlineContent } from '#parse';

describe('strikethrough', () => {
  it.each(['~~gone~~', '~gone~'])(
    'should delete content between equal tilde runs: %j',
    (source) => {
      expect(parseInlineContent(source)).toMatchObject([
        {
          type: 'delete',
          range: { start: { offset: 0 }, end: { offset: source.length } },
          children: [{ type: 'text', value: 'gone' }],
        },
      ]);
    },
  );

  it('should keep unequal tilde runs as literal text', () => {
    expect(parseInlineContent('~~kept~')).toMatchObject([
      { type: 'text', value: '~~kept~' },
    ]);
  });

  it('should keep tilde runs literal in the strict CommonMark profile', () => {
    expect(
      parseInlineContent('~~kept~~', { profile: 'commonmark' }),
    ).toMatchObject([{ type: 'text', value: '~~kept~~' }]);
  });
});
