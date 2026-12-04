import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import { assertRoundTrip } from './assert';

import type { MdcxRoot } from '#types/ast';

describe('canonical applications', () => {
  it('should preserve application-classified Markdown fields without converting to named bodies', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'heading',
          kind: 'notion',
          form: 'block',
          depth: 4,
          ref: 'heading',
          attributes: { color: 'blue' },
          children: [{ type: 'text', value: 'Classified heading' }],
        },
      ],
    });
  });

  it('should preserve empty application paragraph and formatting constructs', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'paragraph',
          kind: 'notion',
          form: 'block',
          ref: 'empty-block',
          children: [],
        },
        {
          type: 'paragraph',
          children: [
            {
              type: 'strong',
              kind: 'notion',
              form: 'inline',
              ref: 'empty-inline',
              children: [],
            },
          ],
        },
      ],
    });
  });

  it('should order numeric-looking attribute keys by UTF-16 units', () => {
    const source = stringify({
      type: 'root',
      attributes: { '2': 'two', '10': 'ten', 'title': 'first' },
      children: [],
    });
    expect(source).toMatch(/title:.*["']10["']:.*["']2["']:/u);
  });

  it.each(['page', 'database'])(
    'should preserve application document classification %s',
    (type) => {
      assertRoundTrip({
        type,
        kind: 'notion',
        form: 'document',
        ref: 'doc-1',
        attributes: {
          title: '0012',
          enabled: false,
          absent: null,
          children: [{ type: 'ordinary-data' }],
        },
        children: [
          {
            type: 'heading',
            depth: 2,
            children: [{ type: 'text', value: 'Introduction' }],
          },
          {
            type: 'metric',
            kind: 'custom',
            form: 'block',
            ref: 'metric-1',
            attributes: {
              values: [42, 'false', null],
              nested: { position: 'semantic', data: true },
            },
            children: [],
          },
        ],
      });
    },
  );

  it('should protect native and generic namespaces against a different parsing default', () => {
    const ast: MdcxRoot<string> = {
      type: 'root',
      children: [
        {
          type: 'heading',
          depth: 3,
          children: [{ type: 'text', value: 'Native' }],
        },
        {
          type: 'callout',
          kind: 'custom',
          form: 'block',
          children: [
            { type: 'paragraph', children: [{ type: 'text', value: 'Body' }] },
          ],
        },
      ],
    };
    expect(
      normalize(
        parse(
          stringify(ast, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
          { defaultNodeKind: 'notion' },
        ).json(),
      ),
    ).toEqual(normalize(ast));
  });

  it.each(['all', 'auto', 'none'] as const)(
    'should preserve owned container under %s closing policy',
    (closingMarkers) => {
      const ast: MdcxRoot<string> = {
        type: 'root',
        children: [
          {
            type: 'callout',
            kind: 'notion',
            form: 'block',
            ref: 'outer',
            children: [
              {
                type: 'section',
                kind: 'custom',
                form: 'block',
                ref: 'inner',
                children: [],
              },
              {
                type: 'paragraph',
                children: [{ type: 'text', value: 'After empty child' }],
              },
            ],
          },
          { type: 'paragraph', children: [{ type: 'text', value: 'Sibling' }] },
        ],
      };
      const source = stringify(ast, {
        closingMarkers,
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });
      expect(normalize(parse(source).json())).toEqual(normalize(ast));
      expect(
        stringify(parse(source), {
          closingMarkers,
          includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        }),
      ).toBe(source);
    },
  );

  it('should canonicalize equivalent nested mappings using UTF-16 ordering', () => {
    const first: MdcxRoot = {
      type: 'root',
      attributes: { z: { é: 1, a: 2 }, title: 'first', a: false },
      children: [],
    };
    const second: MdcxRoot = {
      type: 'root',
      attributes: { a: false, title: 'first', z: { a: 2, é: 1 } },
      children: [],
    };
    expect(
      stringify(first, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      }),
    ).toBe(
      stringify(second, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      }),
    );
  });
});
