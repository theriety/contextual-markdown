import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { normalize } from '#tree';

describe('HTML annotation boundaries', () => {
  it('should distinguish indented literal markers from aligned control markers', () => {
    const tree = parse(':: html:#s\n  <style>\n  ;; #literal\n;; #s').json();

    expect(tree).toMatchObject({
      children: [{ type: 'html', value: '<style>\n;; #literal', ref: 's' }],
    });
  });

  it('should recognize the target after an empty line without consuming its closer', () => {
    expect(parse(':: html:html#s\n\n<style>\n;; #s').json()).toMatchObject({
      children: [{ type: 'html', value: '<style>', ref: 's' }],
    });
  });

  it('should retain original UTF-16 coordinates through CRLF body prefixes', () => {
    const source = ':: html:html#s\r\n  <style>😀\r\n  x\r\n;; #s';
    const node = parse(source).json().children.at(0);

    expect(node?.range).toEqual({
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 4, column: 6, offset: source.length },
    });
    expect(node).toMatchObject({ value: '<style>😀\nx' });
  });

  it('should reject a local mismatch rather than search a parent reference', () => {
    expect(() =>
      parse(
        ':: note#outer\n  :: html:html#inner\n    <style>\n  ;; #outer\n;; #outer',
      ),
    ).toThrow();
  });

  it('should leave unannotated CommonMark HTML opaque through marker-looking text', () => {
    expect(
      normalize(
        parse('<style>\n;; #literal', { profile: 'commonmark' }).json(),
      ),
    ).toMatchObject({
      children: [{ type: 'html', value: '<style>\n;; #literal' }],
    });
  });

  it('should use HTML fallback without overriding configured resolution or explicit selectors', () => {
    const source = '<style>\nx';

    expect([
      parse(source).json().children.at(0),
      parse(source, { defaultNodeKind: 'notion' }).json().children.at(0),
      parse(source, {
        defaultNodeKind: 'notion',
        resolveNodeKind: () => 'other',
      })
        .json()
        .children.at(0),
      parse(':: common:html\n  <style>\n;;', {
        resolveNodeKind: () => {
          throw new Error('must bypass');
        },
      })
        .json()
        .children.at(0),
    ]).toMatchObject([
      { kind: 'html' },
      { kind: 'notion' },
      { kind: 'other' },
      { type: 'html', value: '<style>' },
    ]);
  });
});
