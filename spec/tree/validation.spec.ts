import { describe, expect, it } from 'vitest';

import { isFlow, isPhrasing, isRoot, validateTree } from '#tree';

import type { MdcxNode, MdcxRoot } from '#types';

describe('fn:validateTree', () => {
  it('should accept independent mixed namespaces and classified document roots', () => {
    for (const type of ['page', 'database']) {
      const tree: MdcxRoot<'notion' | 'futureApp'> = {
        type,
        kind: 'notion',
        form: 'document',
        ref: 'document',
        children: [
          {
            type: 'heading',
            depth: 2,
            children: [{ type: 'text', value: 'Introduction' }],
          },
          { type: 'widget', kind: 'futureApp', form: 'block', children: [] },
        ],
      };
      expect(() => validateTree(tree)).not.toThrow();
    }
  });

  it('should reject cycles without rejecting shared unreferenced occurrences', () => {
    const cycle: MdcxRoot = { type: 'root', children: [] };
    const container: MdcxNode = { type: 'blockquote', children: [] };
    container.children.push(container);
    cycle.children.push(container);
    expect(() => validateTree(cycle)).toThrow();
    const paragraph = { type: 'paragraph', children: [] };
    expect(() =>
      validateTree({ type: 'root', children: [paragraph, paragraph] }),
    ).not.toThrow();
  });

  it('should scope identities by namespace across all forms', () => {
    const node = {
      type: 'callout',
      kind: 'notion',
      form: 'block',
      ref: 'same',
      children: [],
    };
    expect(() =>
      validateTree({
        type: 'root',
        children: [node, { ...node, kind: 'custom' }],
      }),
    ).not.toThrow();
    expect(() =>
      validateTree({
        type: 'root',
        children: [
          node,
          {
            type: 'paragraph',
            children: [
              {
                type: 'mention',
                kind: 'notion',
                form: 'inline',
                ref: 'same',
                children: [],
              },
            ],
          },
        ],
      }),
    ).toThrow();
  });

  it('should reject non-JSON attributes and top-level structural duplicates', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    for (const attributes of [
      { invalid: undefined },
      { invalid: Infinity },
      { invalid: () => 1 },
      { invalid: Symbol('x') },
      { invalid: Array(1) },
      cyclic,
      { type: 'page' },
      { kind: 'notion' },
      { form: 'block' },
      { ref: 'x' },
    ]) {
      expect(() =>
        validateTree({ type: 'root', attributes, children: [] }),
      ).toThrow();
    }

    expect(() =>
      validateTree({
        type: 'root',
        attributes: {
          nested: { kind: 'notion', type: 'page', ref: 'x', form: 'block' },
        },
        children: [],
      }),
    ).not.toThrow();
  });

  it('should reject malformed external envelopes without invoking accessors', () => {
    const accesses: string[] = [];
    const accessor = Object.defineProperty({}, 'type', {
      enumerable: true,
      get: () => {
        accesses.push('type');

        return 'root';
      },
    });

    for (const candidate of [
      null,
      [],
      new Date(),
      accessor,
      { type: 'root', children: [], extra: 1 },
      { type: 'root', children: [], kind: '' },
      { type: 'root', children: [], form: 'document' },
      { type: 'page', kind: 'notion', children: [] },
      { type: 'root', children: [], ref: 'bad ref' },
      { type: 'root', children: [], attributes: [] },
      { type: 'root', children: [], data: [] },
      { type: 'root', children: [], [Symbol('hidden')]: true },
    ]) {
      expect(() => validateTree(candidate)).toThrow();
    }

    expect(accesses).toEqual([]);
  });

  it('should validate source coordinate ordering and coordinate domains', () => {
    for (const range of [
      null,
      { start: {}, end: {} },
      { start: { line: 1, column: 1 }, end: { line: 0, column: 1 } },
      { start: { line: 2, column: 1 }, end: { line: 1, column: 1 } },
      { start: { line: 1, column: 2 }, end: { line: 1, column: 1 } },
      {
        start: { line: 1, column: 1, offset: 2 },
        end: { line: 1, column: 2, offset: 1 },
      },
      {
        start: { line: 1, column: 1, offset: -1 },
        end: { line: 1, column: 2 },
      },
      {
        start: { line: 1, column: 1, unknown: true },
        end: { line: 1, column: 2 },
      },
      {
        start: { line: 1, column: 1 },
        end: { line: 1, column: 2 },
        unknown: true,
      },
    ]) {
      expect(() =>
        validateTree({ type: 'root', children: [], range }),
      ).toThrow();
    }
  });

  it('should reject malformed native fields instead of treating them as application constructs', () => {
    for (const node of [
      { type: 'heading', depth: '2', children: [] },
      { type: 'heading', depth: 7, children: [] },
      { type: 'paragraph', children: null },
      { type: 'code', value: 42 },
      { type: 'definition', identifier: '', url: '/' },
      { type: 'definition', identifier: 'a', url: 1 },
      { type: 'list', start: -1, children: [] },
      { type: 'list', ordered: 'false', children: [] },
      { type: 'code', value: 'x', lang: 2 },
      { type: 'table', children: [] },
      {
        type: 'table',
        align: ['diagonal'],
        children: [{ type: 'tableRow', children: [] }],
      },
    ]) {
      expect(() => validateTree({ type: 'root', children: [node] })).toThrow();
    }

    for (const node of [
      { type: 'inlineCode', value: '' },
      { type: 'inlineCode', value: 'a\nb' },
      { type: 'imageReference', identifier: 'a', referenceType: 'other' },
    ]) {
      expect(() =>
        validateTree({
          type: 'root',
          children: [{ type: 'paragraph', children: [node] }],
        }),
      ).toThrow();
    }
  });

  it('should enforce the shared nesting ceiling on external trees', () => {
    let node: MdcxNode = { type: 'blockquote', children: [] };

    for (let depth = 0; depth < 127; depth++) {
      node = { type: 'blockquote', children: [node] };
    }

    expect(() =>
      validateTree({ type: 'root', children: [node] }),
    ).not.toThrow();
    expect(() =>
      validateTree({
        type: 'root',
        children: [{ type: 'blockquote', children: [node] }],
      }),
    ).toThrow();
  });

  it('should distinguish document, flow and phrasing categories through checked guards', () => {
    expect([
      isRoot({ type: 'root', children: [] }),
      isRoot({ type: 'paragraph', children: [] }),
      isFlow({ type: 'definition', identifier: 'a', url: '/' }),
      isFlow({ type: 'text', value: 'a' }),
      isPhrasing({ type: 'text', value: 'a' }),
      isPhrasing({ type: 'listItem', children: [] }),
    ]).toEqual([true, false, true, false, true, false]);
  });

  it('should reject application HTML placed contrary to its form [CORR-P2-101]', () => {
    expect(() =>
      validateTree({
        type: 'root',
        children: [
          { type: 'html', kind: 'notion', form: 'inline', value: '<i>' },
        ],
      }),
    ).toThrow();
    expect(() =>
      validateTree({
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              { type: 'html', kind: 'notion', form: 'block', value: '<i>' },
            ],
          },
        ],
      }),
    ).toThrow();
  });

  it('should reject nonprimitive reference associations without invoking coercion [CORR-P2-102]', () => {
    const calls: string[] = [];

    for (const referenceType of [
      ['full'],
      // eslint-disable-next-line sonarjs/no-primitive-wrappers -- intentionally invalid external AST value
      new String('full'),
      {
        toString: () => {
          calls.push('coercion');

          return 'full';
        },
      },
    ]) {
      expect(() =>
        validateTree({
          type: 'root',
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'linkReference',
                  identifier: 'id',
                  referenceType,
                  children: [],
                },
              ],
            },
          ],
        }),
      ).toThrow();
    }

    expect(calls).toEqual([]);
  });
});
