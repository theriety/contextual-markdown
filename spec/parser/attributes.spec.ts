import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

describe('fn:parse', () => {
  describe('restricted annotation profile', () => {
    it('should treat an apostrophe inside a plain scalar as literal data', () => {
      expect(parse(":note[X]{text: don't}").json()).toMatchObject({
        children: [{ children: [{ attributes: { text: "don't" } }] }],
      });
    });

    it('should preserve YAML 1.2 scalar types and quoted delimiter characters', () => {
      expect(
        parse(
          ':note[X]{text: "A brace: }", digits: "0012", word: "false", enabled: false, empty: null, yes: yes, data: {values: [1, true]}}',
        ).json(),
      ).toMatchObject({
        children: [
          {
            children: [
              {
                attributes: {
                  text: 'A brace: }',
                  digits: '0012',
                  word: 'false',
                  enabled: false,
                  empty: null,
                  yes: 'yes',
                  data: { values: [1, true] },
                },
              },
            ],
          },
        ],
      });
    });

    it.each([
      '{a: 1, a: 2}',
      '{value: !!str hello}',
      '{value: &anchor hello}',
      '{source: &a hello, value: *a}',
      '{value: .nan}',
      '{value: .inf}',
      '{value: 9007199254740993}',
      '{1: value}',
      '{value: 1 # comment}',
      '{value:\n 1}',
    ])('should reject unsupported mapping syntax: %s', (mapping) => {
      expect(() => parse(`:note[X]${mapping}`)).toThrow();
    });

    it.each(['type', 'kind', 'form', 'ref'])(
      'should reject top-level structural attribute %s',
      (key) => {
        expect(() => parse(`:note[X]{${key}: value}`)).toThrow();
      },
    );

    it('should preserve structural-looking nested keys and children as data', () => {
      expect(
        parse(
          ':note[X]{data: {type: heading, kind: notion, form: inline, ref: x}, children: [1, 2]}',
        ).json(),
      ).toMatchObject({
        children: [
          {
            children: [
              {
                attributes: {
                  data: {
                    type: 'heading',
                    kind: 'notion',
                    form: 'inline',
                    ref: 'x',
                  },
                  children: [1, 2],
                },
                children: [{ type: 'text', value: 'X' }],
              },
            ],
          },
        ],
      });
    });

    it('should preserve prototype-like dictionary keys without prototype mutation', () => {
      const ast = parse(
        ':note[X]{__proto__: {safe: true}, constructor: value}',
      ).json();
      expect(ast).toMatchObject({
        children: [
          {
            children: [
              {
                attributes: {
                  ['__proto__']: { safe: true },
                  constructor: 'value',
                },
              },
            ],
          },
        ],
      });
      expect(Object.prototype).not.toHaveProperty('safe');
    });

    it('should accept the 16384-byte mapping boundary and reject one byte above it', () => {
      const overhead = '{value: ""}'.length;
      const value = 'a'.repeat(16_384 - overhead);
      expect(parse(`:note[X]{value: "${value}"}`).json()).toMatchObject({
        children: [{ children: [{ attributes: { value } }] }],
      });
      expect(() => parse(`:note[X]{value: "${value}a"}`)).toThrow();
    });

    it('should count annotation bytes as UTF-8 instead of UTF-16', () => {
      expect(() => parse(`:note[X]{value: "${'💡'.repeat(4096)}"}`)).toThrow();
    });

    it('should bound nested mapping depth independently of source size', () => {
      const valid = '{x: '.repeat(16) + 'true' + '}'.repeat(16);
      expect(() => parse(`:note[X]${valid}`)).not.toThrow();
      expect(() => parse(`:note[X]{x: ${valid}}`)).toThrow();
    });

    it('should bound front matter by UTF-8 bytes', () => {
      expect(() =>
        parse(`---\nvalue: "${'💡'.repeat(16_384)}"\n---`),
      ).toThrow();
    });

    it('should share nesting budgets across embedded block and inline parsing [AUD-P02]', () => {
      const source =
        Array.from(
          { length: 100 },
          (_, depth) => `${'  '.repeat(depth)}:: note`,
        ).join('\n') +
        '\n' +
        '  '.repeat(100) +
        ':note['.repeat(40) +
        'x' +
        ']'.repeat(40);
      expect(() => parse(source)).toThrow();
    });
  });
});
