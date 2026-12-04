import { describe, expect, it } from 'vitest';

import { resolveNodeKind, validateParseOptions } from '#tree';

describe('fn:resolveNodeKind', () => {
  it('should prefer explicit namespaces and bypass inference including explicit common', () => {
    const context = { type: 'heading', form: 'block', attributes: {} } as const;
    expect(
      resolveNodeKind(
        context,
        {
          defaultNodeKind: 'notion',
          resolveNodeKind: () => {
            throw new Error('must bypass');
          },
        },
        { explicitKind: 'common', fallback: 'common' },
      ),
    ).toBe('common');
    expect(
      resolveNodeKind(
        context,
        { defaultNodeKind: 'notion', resolveNodeKind: () => 'github' },
        { fallback: 'common' },
      ),
    ).toBe('github');
    expect(
      resolveNodeKind(
        context,
        { defaultNodeKind: 'notion', resolveNodeKind: () => undefined },
        { fallback: 'common' },
      ),
    ).toBe('notion');
    expect(resolveNodeKind(context, {}, { fallback: 'common' })).toBe('common');
    expect(
      resolveNodeKind(
        { ...context, type: 'callout' },
        {},
        { fallback: 'custom' },
      ),
    ).toBe('custom');
  });

  it('should supply deeply immutable semantic input without freezing caller attributes', () => {
    const attributes = { nested: { enabled: true }, tags: ['a'] };
    const contexts: unknown[] = [];
    const resolved = resolveNodeKind(
      { type: 'issue', form: 'inline', ref: 'issue-1', attributes },
      {
        defaultNodeKind: 'notion',
        resolveNodeKind: (context) => {
          contexts.push(context);
          expect([
            Object.isFrozen(context),
            Object.isFrozen(context.attributes),
            Object.isFrozen(context.attributes.nested),
            Object.isFrozen(context.attributes.tags),
          ]).toEqual([true, true, true, true]);

          return 'github';
        },
      },
    );
    expect({ resolved, contexts }).toEqual({
      resolved: 'github',
      contexts: [
        {
          type: 'issue',
          form: 'inline',
          ref: 'issue-1',
          attributes,
          defaultNodeKind: 'notion',
        },
      ],
    });
    attributes.nested.enabled = false;
    attributes.tags.push('b');
    expect(contexts).toEqual([
      {
        type: 'issue',
        form: 'inline',
        ref: 'issue-1',
        attributes: { nested: { enabled: true }, tags: ['a'] },
        defaultNodeKind: 'notion',
      },
    ]);
  });

  it('should reject invalid defaults, invalid determinations and resolver exceptions', () => {
    for (const defaultNodeKind of ['', 'bad namespace', ':notion']) {
      expect(() => validateParseOptions({ defaultNodeKind })).toThrow();
    }

    expect(() =>
      resolveNodeKind(
        { type: 'callout', form: 'block', attributes: {} },
        { defaultNodeKind: 'notion', resolveNodeKind: () => '' },
      ),
    ).toThrow();
    expect(() =>
      resolveNodeKind(
        { type: 'callout', form: 'block', attributes: {} },
        {
          defaultNodeKind: 'notion',
          resolveNodeKind: () => {
            throw new Error('classification failed');
          },
        },
      ),
    ).toThrow();
  });

  it('should require explicit diagnostics when recovery mode is selected', () => {
    expect(() =>
      validateParseOptions({ mode: 'recover', onDiagnostic: () => undefined }),
    ).not.toThrow();
    expect(() =>
      Reflect.apply(validateParseOptions, undefined, [{ mode: 'recover' }]),
    ).toThrow();
  });
});
