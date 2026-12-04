import { describe, expect, it } from 'vitest';

import { assertAnnotationNamedStrings } from '#parser/annotation/runtime';
import { validateTree } from '#tree';

const violation = (pattern: RegExp): unknown =>
  expect.objectContaining({
    code: 'MDCX_ANNOTATION_PROFILE_VIOLATION',
    message: expect.stringMatching(pattern),
  });

/**
 * nests a value inside single-key objects
 * @param levels number of wrapping objects
 * @param leaf innermost value
 * @returns nested mapping
 */
function nest(levels: number, leaf: unknown): unknown {
  let value = leaf;

  for (let level = 0; level < levels; level++) {
    value = { nested: value };
  }

  return value;
}

describe('fn:validateTree', () => {
  describe('attribute values', () => {
    it('should accept bounded JSON data including shared acyclic references', () => {
      const shared = { label: 'shared' };

      for (const attributes of [
        // the attribute mapping itself is the first of 16 permitted levels
        nest(16, 'leaf'),
        Object.assign(Object.create(null) as object, { plain: true }),
        { ratio: 0.5, max: Number.MAX_SAFE_INTEGER, none: null },
        { first: shared, second: [shared, [shared]] },
      ]) {
        expect(() =>
          validateTree({ type: 'root', attributes, children: [] }),
        ).not.toThrow();
      }
    });

    it('should reject collections nested beyond the depth limit', () => {
      for (const attributes of [nest(17, 'leaf'), nest(16, [])]) {
        expect(() =>
          validateTree({ type: 'root', attributes, children: [] }),
        ).toThrowError(violation(/depth exceeds the limit of 16/u));
      }
    });

    it('should reject unsafe integers', () => {
      expect(() =>
        validateTree({
          type: 'root',
          attributes: { big: 2 ** 53 },
          children: [],
        }),
      ).toThrowError(violation(/integers must be safe/u));
    });

    it('should reject objects that are not plain JSON objects', () => {
      for (const value of [new Date(0), new Map(), /pattern/u]) {
        expect(() =>
          validateTree({
            type: 'root',
            attributes: { value },
            children: [],
          }),
        ).toThrowError(violation(/plain JSON objects/u));
      }
    });

    it('should reject symbol keys, accessors and hidden properties on objects', () => {
      for (const value of [
        { [Symbol('hidden')]: 1 },
        Object.defineProperty({}, 'computed', {
          enumerable: true,
          get: () => 1,
        }),
        Object.defineProperty({}, 'hidden', { value: 1, enumerable: false }),
      ]) {
        expect(() =>
          validateTree({
            type: 'root',
            attributes: { value },
            children: [],
          }),
        ).toThrowError(violation(/enumerable string data properties/u));
      }
    });

    it('should reject merge keys', () => {
      expect(() =>
        validateTree({
          type: 'root',
          attributes: { nested: { '<<': { inherited: true } } },
          children: [],
        }),
      ).toThrowError(violation(/merge keys/u));
    });

    it('should reject arrays carrying non-index properties', () => {
      for (const value of [
        Object.assign([1], { extra: 1 }),
        Object.assign([1], { [Symbol('hidden')]: 1 }),
      ]) {
        expect(() =>
          validateTree({
            type: 'root',
            attributes: { value },
            children: [],
          }),
        ).toThrowError(violation(/only indexed JSON values/u));
      }
    });

    it('should reject array items that are accessors or hidden', () => {
      for (const value of [
        Object.defineProperty([0], '0', { enumerable: true, get: () => 1 }),
        Object.defineProperty([0], '0', { enumerable: false }),
      ]) {
        expect(() =>
          validateTree({
            type: 'root',
            attributes: { value },
            children: [],
          }),
        ).toThrowError(violation(/enumerable data properties/u));
      }
    });
  });
});

describe('fn:assertAnnotationNamedStrings', () => {
  it('should allow application names that are not grammar selectors', () => {
    expect(() =>
      assertAnnotationNamedStrings(
        { kind: 'notion', type: 'page', ref: 'x', nested: { form: 'block' } },
        {},
      ),
    ).not.toThrow();
  });

  it('should reject the reserved form selector at the requested position', () => {
    const position = { line: 3, column: 5, offset: 20 };

    expect(() =>
      assertAnnotationNamedStrings(
        { form: 'block' },
        { name: 'Attributes', position },
      ),
    ).toThrowError(
      expect.objectContaining({
        code: 'MDCX_ANNOTATION_PROFILE_VIOLATION',
        message: expect.stringMatching(/^Attributes property "form"/u),
        position,
      }),
    );
  });
});
