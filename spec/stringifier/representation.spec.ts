import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify, stringifyInlineContent } from '#stringify';

import { normalize } from '#tree';

import type { MdcxPhrasingContent, MdcxRoot } from '#types/ast';

describe('writer representation', () => {
  it.each(['<foo', '<style>\n</style>\ntext', '<div>\n'])(
    'should reject a literal that cannot form one HTML block: %j',
    (value) => {
      expect(() =>
        stringify({ type: 'root', children: [{ type: 'html', value }] }),
      ).toThrow();
    },
  );

  it.each(
    (['full', 'collapsed', 'shortcut'] as const).flatMap((referenceType) =>
      (['linkReference', 'imageReference'] as const).flatMap((type) =>
        (['document', 'fragment'] as const).map((entrypoint) => ({
          referenceType,
          type,
          entrypoint,
        })),
      ),
    ),
  )(
    'should reject an unbound $referenceType $type in a $entrypoint',
    ({ referenceType, type, entrypoint }) => {
      const node: MdcxPhrasingContent =
        type === 'linkReference'
          ? {
              type,
              identifier: 'missing',
              referenceType,
              children: [{ type: 'text', value: 'missing' }],
            }
          : { type, identifier: 'missing', referenceType, alt: 'missing' };

      expect(() =>
        entrypoint === 'fragment'
          ? stringifyInlineContent([node])
          : stringify({
              type: 'root',
              children: [{ type: 'paragraph', children: [node] }],
            }),
      ).toThrow();
    },
  );

  it('should reject native formatting whose only content is a hard break', () => {
    expect(() =>
      stringifyInlineContent(
        [{ type: 'emphasis', children: [{ type: 'break' }] }],
        { profile: 'commonmark' },
      ),
    ).toThrow();
  });

  it.each(['paragraph', 'definition'] as const)(
    'should reject tight native paragraph followed by %s while retaining MDCX envelopes',
    (type) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'list',
            ordered: false,
            spread: false,
            children: [
              {
                type: 'listItem',
                spread: false,
                children: [
                  {
                    type: 'paragraph',
                    children: [{ type: 'text', value: 'a' }],
                  },
                  type === 'paragraph'
                    ? {
                        type: 'paragraph',
                        children: [{ type: 'text', value: 'b' }],
                      }
                    : { type: 'definition', identifier: 'b', url: '/b' },
                ],
              },
            ],
          },
        ],
      };

      expect(() => stringify(ast, { profile: 'commonmark' })).toThrow();
      expect(
        normalize(
          parse(
            stringify(ast, {
              includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
            }),
          ).json(),
        ),
      ).toEqual(normalize(ast));
    },
  );

  it.each([
    [{ table_width: 2, has_column_header: true }, '| a   | b   |'],
    [
      { table_width: 2, has_column_header: true, tone: 'info' },
      ':: { tone: info }\n| a   | b   |',
    ],
  ])(
    'should omit table attributes reconstructed from the native shape: %j',
    (attributes, opening) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'table',
            attributes,
            align: [null, null],
            children: [
              {
                type: 'tableRow',
                children: [
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'a' }],
                  },
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'b' }],
                  },
                ],
              },
            ],
          },
        ],
      };

      expect(stringify(ast)).toBe(`${opening}\n| --- | --- |`);
    },
  );
});
