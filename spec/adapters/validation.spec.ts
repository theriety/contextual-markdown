import { describe, expect, it } from 'vitest';

import { parse } from '#index';

import type { Adapter, CustomBlock, MdcxNode } from '#index';

describe('adapter result validation', () => {
  it('should reject a structural result inside a native blockquote', () => {
    const adapter: Adapter<MdcxNode<string>> = {
      custom: {
        parse: (body) =>
          body === 'Item'
            ? { type: 'listItem', spread: false, children: [] }
            : null,
        stringify: () => null,
      },
    };

    expect(() => parse('> Item', { adapters: { item: adapter } })).toThrowError(
      expect.objectContaining({ code: 'MDCX_AST_INVALID' }),
    );
  });

  it('should preserve the cause of an untyped recognizer failure', () => {
    const cause = new Error('Untyped failure');
    const adapter: Adapter = {
      custom: {
        parse: () => {
          throw cause;
        },
        stringify: () => null,
      },
    };

    expect(() =>
      parse('Untyped body', { adapters: { notice: adapter } }),
    ).toThrowError(
      expect.objectContaining({ cause, code: 'MDCX_AST_INVALID' }),
    );
  });

  it('should reject a valid hook node made invalid by its authoritative native envelope', () => {
    const adapter: Adapter = {
      custom: {
        parse: () => ({ type: 'thematicBreak' }),
        stringify: () => null,
      },
    };

    expect(() =>
      parse(':: common:heading\n# Heading\n;;', {
        adapters: { heading: adapter },
      }),
    ).toThrow();
  });

  it('should reject a hook result that violates its native parent containment', () => {
    const adapter: Adapter<MdcxNode<string>> = {
      custom: {
        parse: (body) =>
          body === '- Item' ? { type: 'tableRow', children: [] } : null,
        stringify: () => null,
      },
    };

    expect(() => parse('- Item', { adapters: { item: adapter } })).toThrow();
  });

  it('should reject duplicate source references before a parser can erase their bodies', () => {
    const adapter: Adapter<CustomBlock<string>> = {
      custom: {
        parse: () => ({
          type: 'notice',
          kind: 'custom',
          form: 'block',
          children: [],
        }),
        stringify: () => '',
      },
    };

    expect(() =>
      parse(
        ':: custom:notice#same\n  First\n;;\n\n:: custom:notice#same\n  Second\n;;',
        { adapters: { notice: adapter } },
      ),
    ).toThrow();
  });

  it('should reject invalid source identity before invoking custom parsing', () => {
    const adapter: Adapter = {
      custom: {
        parse: () => {
          throw new Error('Hook ran before source validation');
        },
        stringify: () => null,
      },
    };

    expect(() =>
      parse(
        ':: custom:notice#same\n  First\n;;\n\n:: custom:notice#same\n  Second\n;;',
        { adapters: { notice: adapter } },
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'MDCX_DUPLICATE_IDENTITY' }),
    );
  });

  it('should reject duplicate references introduced by a returned subtree', () => {
    const adapter: Adapter<CustomBlock<string>> = {
      custom: {
        parse: () => ({
          type: 'notice',
          kind: 'custom',
          form: 'block',
          children: [
            {
              type: 'paragraph',
              ref: 'same',
              children: [{ type: 'text', value: 'First' }],
            },
            {
              type: 'paragraph',
              ref: 'same',
              children: [{ type: 'text', value: 'Second' }],
            },
          ],
        }),
        stringify: () => '',
      },
    };

    expect(() =>
      parse(':: custom:notice\n  Body\n;;', { adapters: { notice: adapter } }),
    ).toThrow();
  });

  it('should preserve parser failure context and the original cause', () => {
    const cause = new Error('Parser failure');
    const adapter: Adapter = {
      custom: {
        parse: () => {
          throw cause;
        },
        stringify: () => null,
      },
    };

    expect(() =>
      parse(':: custom:notice\n  Body\n;;', { adapters: { notice: adapter } }),
    ).toThrowError(expect.objectContaining({ cause }));
  });
});
