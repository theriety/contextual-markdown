import { describe, expect, it } from 'vitest';

import { parse, parseInlineContent } from '#parse';

import { normalize } from '#tree';

describe('fn:parse', () => {
  it('should retain the mdast root and recursive Markdown foundation', () => {
    expect(normalize(parse('# Introduction\n\n**Read** this.').json())).toEqual(
      {
        type: 'root',
        children: [
          {
            type: 'heading',
            depth: 1,
            children: [{ type: 'text', value: 'Introduction' }],
          },
          {
            type: 'paragraph',
            children: [
              { type: 'strong', children: [{ type: 'text', value: 'Read' }] },
              { type: 'text', value: ' this.' },
            ],
          },
        ],
      },
    );
  });
});

describe('fn:parseInlineContent', () => {
  it('should transform standalone phrasing and remove selected inline nodes', () => {
    expect(
      parseInlineContent('**Ready** :note[x]', {
        onNode: (node) => (node.type === 'note' ? null : undefined),
      }),
    ).toMatchObject([
      { type: 'strong', children: [{ value: 'Ready' }] },
      { type: 'text', value: ' ' },
    ]);
  });

  it('should reject document metadata on standalone inline parsing', () => {
    expect(() =>
      parseInlineContent('Text', {
        document: { kind: 'notion', type: 'page' },
      }),
    ).toThrow();
  });

  it('should reject a block replacement in standalone phrasing', () => {
    expect(() =>
      parseInlineContent('Text', {
        onNode: () => ({ type: 'paragraph', children: [] }),
      }),
    ).toThrow();
  });

  it('should parse standalone phrasing through the same syntax contract', () => {
    expect(parseInlineContent('**Ready** :notion:status[x]#s')).toMatchObject([
      { type: 'strong', children: [{ value: 'Ready' }] },
      { type: 'text', value: ' ' },
      { type: 'status', kind: 'notion', form: 'inline', ref: 's' },
    ]);
  });

  it.each([':[]', ':[a **b**]', ':[:note[x]]'])(
    'should reject ambiguous anonymous inline targets: %s',
    (source) => {
      expect(() => parse(source)).toThrow();
    },
  );
});
