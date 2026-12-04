import { describe, expect, it } from 'vitest';

import { parseDocument } from 'yaml';

import { parse } from '#parse';

import { readAttributes } from '#parser/annotation';

import { assertAnnotationNesting } from '#parser/annotation/nesting';

import { validateAnnotationNode } from '#parser/annotation/syntax';

import { stringify } from '#stringify';

import { validateTree } from '#tree';

describe('fn:assertAnnotationNesting', () => {
  it('should leave an empty YAML document to semantic mapping validation', () => {
    expect(() =>
      assertAnnotationNesting({
        source: '---\n',
        context: {},
        getPosition: (offset) => ({ line: 1, column: offset + 1, offset }),
      }),
    ).not.toThrow();
  });
});

describe('fn:validateAnnotationNode', () => {
  it('should enforce collection depth on independently parsed YAML', () => {
    const document = parseDocument('{x: '.repeat(17) + 'true' + '}'.repeat(17));

    expect(() =>
      validateAnnotationNode({
        node: document.contents,
        depth: 1,
        context: {},
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'MDCX_ANNOTATION_PROFILE_VIOLATION' }),
    );
  });
  // source parsing rejects these keys early; the parsed-YAML boundary also rejects them independently.
  it.each(['? [a, b]\n: value', '1: value'])(
    'should reject a parsed Core mapping with a non-string key: %s',
    (source) => {
      const document = parseDocument(source, {
        version: '1.2',
        schema: 'core',
        stringKeys: false,
      });

      expect(() =>
        validateAnnotationNode({
          node: document.contents,
          depth: 1,
          context: {},
        }),
      ).toThrowError(
        expect.objectContaining({ code: 'MDCX_ANNOTATION_PROFILE_VIOLATION' }),
      );
    },
  );
});

describe('fn:readAttributes', () => {
  it.each([{ value: null }, { value: 'value' }, { value: [1, true] }])(
    'should reject a JSON value that is not a mapping: $value',
    ({ value }) => {
      expect(() => readAttributes(value)).toThrowError(
        expect.objectContaining({ code: 'MDCX_ANNOTATION_PROFILE_VIOLATION' }),
      );
    },
  );

  it('should preserve typed nested mapping values', () => {
    const value: unknown = {
      enabled: false,
      empty: null,
      count: 1.5,
      nested: { values: ['0012', true, null] },
    };

    expect(readAttributes(value)).toEqual(value);
  });
});

describe('fn:validateTree', () => {
  it('should reject external attribute collections beyond the shared depth limit', () => {
    const value = Array.from({ length: 16 }).reduce<unknown>(
      (child) => ({ child }),
      true,
    );

    expect(() =>
      validateTree({ type: 'root', attributes: { value }, children: [] }),
    ).toThrow();
  });
  it('should reject non-data collection members without invoking accessors', () => {
    const accesses: string[] = [];
    const accessor = {
      enumerable: true,
      get: () => {
        accesses.push('read');

        return 1;
      },
    };
    const values = [
      Object.assign([1], { extra: true }),
      Object.assign([1], { [Symbol('extra')]: true }),
      Object.defineProperty([1], '0', accessor),
      Object.defineProperty([1], '0', { enumerable: false }),
      Object.defineProperty({}, 'value', accessor),
      Object.defineProperty({}, 'value', { value: 1 }),
      { [Symbol('value')]: 1 },
      new Date(0),
      { '<<': { inherited: true } },
    ];

    for (const value of values) {
      expect(() =>
        validateTree({ type: 'root', attributes: { value }, children: [] }),
      ).toThrow();
    }

    expect(accesses).toEqual([]);
  });
});

describe('fn:parse', () => {
  it.each(['key: true', '?'])(
    'should count implicit flow-sequence mappings toward the limit: %s',
    (entry) => {
      const accepted =
        ':note[X]{x: ' + '['.repeat(14) + entry + ']'.repeat(14) + '}';
      const rejected =
        ':note[X]{x: ' + '['.repeat(15) + entry + ']'.repeat(15) + '}';

      // an empty explicit YAML key is semantically invalid even below the depth ceiling.
      if (entry !== '?') {
        expect(() => parse(accepted)).not.toThrow();
      }

      expect(() => parse(rejected)).toThrowError(
        expect.objectContaining({
          code: 'MDCX_ANNOTATION_PROFILE_VIOLATION',
          position: expect.objectContaining({
            offset: rejected.indexOf(entry) - Number(entry === '?'),
          }),
        }),
      );
    },
  );

  it('should accept sixteen block mapping levels and reject seventeen', () => {
    const accepted = Array.from(
      { length: 16 },
      (_, index) => '  '.repeat(index) + 'x:' + (index === 15 ? ' true' : ''),
    ).join('\n');
    const rejected =
      'x:\n' +
      accepted
        .split('\n')
        .map((line) => '  ' + line)
        .join('\n');

    expect(() => parse('---\n' + accepted + '\n---')).not.toThrow();
    expect(() => parse('---\n' + rejected + '\n---')).toThrowError(
      expect.objectContaining({ code: 'MDCX_ANNOTATION_PROFILE_VIOLATION' }),
    );
  });

  it('should leave thousands of quoted and block-scalar delimiters opaque', () => {
    const value = '['.repeat(5000);

    expect(
      parse(
        '---\nquoted: "' + value + '"\nliteral: |-\n  ' + value + '\n---',
      ).json(),
    ).toMatchObject({ attributes: { quoted: value, literal: value } });
  });

  it('should report the original UTF-16 position of a nested block mapping overflow', () => {
    const header = '  :: note {title: "💡", x: ';
    const source =
      ':: outer\r\n' + header + '['.repeat(16) + '0' + ']'.repeat(16) + '}\r\n';
    const offset = source.indexOf('[') + 15;

    expect(() => parse(source)).toThrowError(
      expect.objectContaining({
        code: 'MDCX_ANNOTATION_PROFILE_VIOLATION',
        position: { line: 2, column: header.length + 16, offset },
      }),
    );
  });
  it.each([
    {
      source: ':note[X]{x: ' + '['.repeat(5000) + '0' + ']'.repeat(5000) + '}',
      name: 'inline mapping',
    },
    {
      source:
        '---\nx: ' + '['.repeat(20_000) + '0' + ']'.repeat(20_000) + '\n---',
      name: 'front matter',
    },
  ])(
    'should reject deeply nested $name with an actionable resource diagnostic',
    ({ source }) => {
      expect(() => parse(source)).toThrowError(
        expect.objectContaining({ code: 'MDCX_ANNOTATION_PROFILE_VIOLATION' }),
      );
    },
  );

  it('should reject duplicate block-header keys before publishing the named block', () => {
    const source = ':: note {tone: info, tone: warning}\n  Body.\n;;';

    expect(() => parse(source)).toThrowError(
      expect.objectContaining({ code: 'MDCX_ANNOTATION_INVALID' }),
    );
  });

  it('should reject an alias without an earlier anchor declaration', () => {
    expect(() => parse(':note[X]{value: *missing}')).toThrowError(
      expect.objectContaining({ code: 'MDCX_ANNOTATION_PROFILE_VIOLATION' }),
    );
  });

  it('should preserve multiline attribute keys and values through canonical output', () => {
    const ast = {
      type: 'root' as const,
      children: [],
      attributes: { ['line\nkey']: 'first\nsecond\rthird' },
    };

    const source = stringify(ast);

    expect(parse(source).json()).toMatchObject(ast);
    expect(stringify(parse(source))).toBe(source);
  });
  it.each(['{<<: {x: 1}}', '{true: value}'])(
    'should reject unsupported YAML data %s',
    (mapping) => {
      expect(() => parse(`:note[X]${mapping}`)).toThrow();
    },
  );

  it('should preserve escaped quotes and doubled apostrophes while scanning delimiters', () => {
    expect(
      parse(String.raw`:note[X]{single: 'it''s }', double: "a \" }"}`).json(),
    ).toMatchObject({
      children: [
        { children: [{ attributes: { single: "it's }", double: 'a " }' } }] },
      ],
    });
  });
});
