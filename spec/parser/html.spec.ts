import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

describe('HTML annotation boundaries', () => {
  it('should preserve an incomplete style opener across its qualified block envelope', () => {
    const value = '<style\n  type="text/css">\n\nfoo';
    const source = ':: html:html#styles\n' + value + '\n;; #styles';
    const tree = parse(source).json();

    expect(tree).toMatchObject({
      children: [
        {
          type: 'html',
          kind: 'html',
          form: 'block',
          ref: 'styles',
          value,
          range: {
            start: { line: 1, column: 1, offset: 0 },
            end: { line: 6, column: 11, offset: source.length },
          },
        },
      ],
    });

    for (const closingMarkers of ['all', 'none'] as const) {
      const canonical = stringify(tree, {
        closingMarkers,
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });

      expect(canonical.endsWith(';; #styles')).toBe(closingMarkers === 'all');
      expect(normalize(parse(canonical).json())).toEqual(normalize(tree));
      expect(
        stringify(parse(canonical), {
          closingMarkers,
          includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        }),
      ).toBe(canonical);
    }
  });

  it('should retain unclosed HTML while consuming only its owning assertion', () => {
    const source =
      ':: html:html#styles\n<style>\nbody { color: red }\n;; #styles';
    const tree = parse(source).json();

    expect(normalize(tree)).toMatchObject({
      children: [
        {
          type: 'html',
          kind: 'html',
          form: 'block',
          ref: 'styles',
          value: '<style>\nbody { color: red }',
        },
      ],
    });
    const canonical = stringify(tree, {
      closingMarkers: 'all',
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });
    expect(canonical).toContain('\n;; #styles');
    expect(normalize(parse(canonical).json())).toEqual(normalize(tree));
    expect(
      stringify(parse(canonical), {
        closingMarkers: 'all',
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      }),
    ).toBe(canonical);
  });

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

  it('should preserve trailing HTML newlines and tab-only literal lines', () => {
    const tree = parse(':: html:html#s\n  <style>\n  \t\n  \n;; #s').json();

    expect(tree).toMatchObject({ children: [{ value: '<style>\n\t\n' }] });
    const source = stringify(tree, {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });
    expect(normalize(parse(source).json())).toEqual(normalize(tree));
    expect(
      stringify(parse(source), {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      }),
    ).toBe(source);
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

  it('should preserve HTML semantics in each optional closing-marker mode', () => {
    const tree = parse(':: html:html#s\n  <style>\n  ;; literal\n;; #s').json();

    for (const closingMarkers of ['all', 'auto', 'none'] as const) {
      const source = stringify(tree, {
        closingMarkers,
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });
      expect(normalize(parse(source).json())).toEqual(normalize(tree));
      expect(
        stringify(parse(source), {
          closingMarkers,
          includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        }),
      ).toBe(source);
    }
  });
});
