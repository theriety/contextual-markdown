import { describe, expect, it } from 'vitest';

import { parse, parseInlineContent } from '#parse';

describe('inline annotation validation', () => {
  it('should diagnose semantic annotations in textual image alternatives [CORR-P1-101]', () => {
    for (const source of [
      '![:notion:status[Ready]{ok:true}#s](badge.svg)',
      '![:notion:status[Ready]#s][badge]\n\n[badge]: badge.svg',
      '![**:common:[Ready]**](badge.svg)',
    ]) {
      expect(() => parse(source, { onNode: () => null })).toThrow(
        expect.objectContaining({ code: 'MDCX_SYNTAX_INVALID' }),
      );
    }
  });

  it('should reject excessive fragment nesting before recursive hooks [CORR-P1-102]', () => {
    const calls: string[] = [];
    const source = ':note['.repeat(2000) + 'x' + ']'.repeat(2000);

    expect(() =>
      parseInlineContent(source, {
        onNode: (node) => {
          calls.push(node.type);

          return undefined;
        },
      }),
    ).toThrow(expect.objectContaining({ code: 'MDCX_AST_INVALID' }));
    expect(calls).toEqual([]);
  });

  it('should prohibit inline HTML target annotations before namespace resolution', () => {
    for (const source of [
      ':[<i>]',
      ':notion:[<i>]',
      ':html[<i>]',
      ':notion:html[<i>]',
    ]) {
      const calls: string[] = [];

      expect(() =>
        parseInlineContent(source, {
          resolveNodeKind: (context) => {
            calls.push(context.type);

            return 'notion';
          },
        }),
      ).toThrow(expect.objectContaining({ code: 'MDCX_SYNTAX_INVALID' }));
      expect(calls).toEqual([]);
    }
  });
});
