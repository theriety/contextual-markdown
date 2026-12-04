import { describe, expect, it } from 'vitest';

import { parse, parseInlineContent } from '#parse';

import { normalize } from '#tree';

describe('inline annotation transformations', () => {
  it('should validate source fragment identity before removal hooks [CORR-P1-102]', () => {
    const calls: string[] = [];

    expect(() =>
      parseInlineContent(':note[a]#same :note[b]#same', {
        onNode: (node) => {
          calls.push(node.type);

          return null;
        },
      }),
    ).toThrow();
    expect(calls).toEqual([]);
  });

  it('should preserve an explicit inner namespace through an unqualified envelope [CORR-P1-201]', () => {
    expect(
      normalize({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: parseInlineContent(':[:other:[x]#id]'),
          },
        ],
      }),
    ).toEqual({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'text',
              kind: 'other',
              form: 'inline',
              ref: 'id',
              value: 'x',
            },
          ],
        },
      ],
    });
  });

  it.each(['document', 'fragment'] as const)(
    'should reject conflicting inline namespaces before removal hooks in a %s [CORR-P1-201]',
    (entrypoint) => {
      const calls: string[] = [];
      const options = {
        onNode: (node: { type: string }) => {
          calls.push(node.type);

          return null;
        },
      };
      const source = ':notion:[:other:[x]#id]';

      expect(() =>
        entrypoint === 'document'
          ? parse(source, options).json()
          : parseInlineContent(source, options),
      ).toThrow();
      expect(calls).toEqual([]);
    },
  );

  it.each(['document', 'fragment'] as const)(
    'should detect inner identities through unqualified envelopes in a %s [CORR-P1-201]',
    (entrypoint) => {
      const source = ':[:other:[x]#id] :other:[y]#id';
      const calls: string[] = [];
      const options = {
        onNode: (node: { type: string }) => {
          calls.push(node.type);

          return null;
        },
      };

      expect(() =>
        entrypoint === 'document'
          ? parse(source, options).json()
          : parseInlineContent(source, options),
      ).toThrow();
      expect(calls).toEqual([]);
    },
  );

  it('should let an explicit outer selector replace an inferred inner namespace [CORR-P1-201]', () => {
    const children = parseInlineContent(':notion:[:[x]#id]', {
      defaultNodeKind: 'other',
    });

    expect(children).toMatchObject([
      { type: 'text', kind: 'notion', form: 'inline', ref: 'id', value: 'x' },
    ]);
  });
});
