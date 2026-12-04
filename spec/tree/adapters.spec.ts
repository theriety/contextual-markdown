import { describe, expect, it } from 'vitest';

import { validateAdapters, validateParseOptions } from '#tree';

import type { AdapterRegistry } from '#types/adapters';

const codec = { parse: () => null, stringify: () => null };

const rejection = (pattern: RegExp): unknown =>
  expect.objectContaining({
    name: 'TypeError',
    message: expect.stringMatching(pattern),
  });

describe('fn:validateAdapters', () => {
  it('should accept an absent registry and complete registrations', () => {
    const adapters: AdapterRegistry = {
      'notice': {},
      'call_out-2': { kind: 'notion' },
      'badge': { kind: 'github', custom: codec },
    };

    expect(() => validateAdapters(undefined)).not.toThrow();
    expect(() => validateAdapters(adapters)).not.toThrow();
  });

  it('should reject a registry that is not a semantic type record', () => {
    for (const adapters of [null, [], 'notice', 1]) {
      expect(() => validateAdapters(adapters)).toThrowError(
        rejection(/semantic type record/u),
      );
    }
  });

  it('should reject invalid semantic types and non-record registrations', () => {
    for (const adapters of [
      { '1notice': {} },
      { 'no tice': {} },
      { notice: null },
      { notice: [] },
      { notice: 'adapter' },
    ]) {
      expect(() => validateAdapters(adapters)).toThrowError(
        rejection(/adapter registration/u),
      );
    }
  });

  it('should reject a namespace that is not a selector identifier', () => {
    for (const kind of [1, '', '1notion', 'no tion']) {
      expect(() => validateAdapters({ notice: { kind } })).toThrowError(
        rejection(/adapter namespace/u),
      );
    }
  });

  it('should reject custom codecs without paired parse and stringify methods', () => {
    for (const custom of [
      null,
      [],
      {},
      { parse: codec.parse },
      { stringify: codec.stringify },
      { parse: 'parse', stringify: codec.stringify },
    ]) {
      expect(() => validateAdapters({ notice: { custom } })).toThrowError(
        rejection(/paired parse and stringify/u),
      );
    }
  });
});

describe('fn:validateParseOptions', () => {
  it('should reject a malformed adapter registry before parsing starts', () => {
    expect(() =>
      validateParseOptions({ adapters: { notice: { kind: '1notion' } } }),
    ).toThrowError(rejection(/adapter namespace/u));
  });
});
