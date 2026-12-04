import { describe, expect, it } from 'vitest';

import { decodeString } from '#syntax/inline/literals';

describe('fn:decodeString', () => {
  it('should unescape ASCII punctuation only', () => {
    expect(decodeString(String.raw`\*\[\\\a`)).toBe(String.raw`*[\\a`);
  });

  it('should decode known named references and keep unknown ones', () => {
    expect(decodeString('&amp;&copy;&unknownname;&amp')).toBe(
      '&©&unknownname;&amp',
    );
  });

  it('should decode decimal and hexadecimal references', () => {
    expect(decodeString('&#65;&#x42;&#X43;&#x10FFFF;')).toBe('ABC\u{10FFFF}');
  });

  it('should map windows-1252 control references to their printable characters', () => {
    expect(decodeString('&#128;&#x9F;&#129;')).toBe('€Ÿ\u{81}');
  });

  it('should replace null, surrogate and out-of-range code points', () => {
    expect(
      decodeString('&#0;&#xD800;&#57343;&#x110000;&#1114112;&#xD7FF;&#xE000;'),
    ).toBe('�����퟿');
  });

  it('should keep references with too many digits literally', () => {
    expect(decodeString('&#x1234567;&#12345678;')).toBe(
      '&#x1234567;&#12345678;',
    );
  });
});
