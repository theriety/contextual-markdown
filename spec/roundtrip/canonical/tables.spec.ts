import { describe, expect, it } from 'vitest';

import { stringify } from '#stringify';

import { assertRoundTrip } from './assert';

describe('canonical tables', () => {
  it('should preserve backslash-pipe values in table code, text and attributes', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'table',
          align: [null],
          children: [
            {
              type: 'tableRow',
              children: [
                {
                  type: 'tableCell',
                  children: [{ type: 'text', value: 'Header' }],
                },
              ],
            },
            {
              type: 'tableRow',
              children: [
                {
                  type: 'tableCell',
                  attributes: { pipe: 'a|b', escaped: String.raw`a\|b` },
                  children: [
                    { type: 'inlineCode', value: String.raw`a\|b` },
                    { type: 'text', value: String.raw` x\|y` },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should preserve intrinsic table row and cell identities and attributes', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'table',
          ref: 'table',
          align: [null],
          children: [
            {
              type: 'tableRow',
              ref: 'header',
              attributes: { audit: { owner: 'A' } },
              children: [
                {
                  type: 'tableCell',
                  ref: 'head-cell',
                  attributes: { audit: { owner: 'B' } },
                  children: [{ type: 'text', value: 'Header' }],
                },
              ],
            },
            {
              type: 'tableRow',
              ref: 'row',
              attributes: { audit: { owner: 'C' } },
              children: [
                {
                  type: 'tableCell',
                  ref: 'cell',
                  attributes: { audit: { owner: 'D' } },
                  children: [{ type: 'text', value: 'Value' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should reject ragged programmatic tables without silently dropping cells', () => {
    expect(() =>
      stringify({
        type: 'root',
        children: [
          {
            type: 'table',
            align: [null],
            children: [
              {
                type: 'tableRow',
                children: [
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'Header' }],
                  },
                ],
              },
              {
                type: 'tableRow',
                children: [
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'One' }],
                  },
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'Two' }],
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toThrow();
  });

  it('should preserve headerless application tables without promoting their first row', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'table',
          kind: 'notion',
          form: 'block',
          ref: 'headerless',
          attributes: { header: false },
          children: [
            {
              type: 'row',
              kind: 'notion',
              form: 'block',
              children: [
                {
                  type: 'column',
                  kind: 'notion',
                  form: 'block',
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'text', value: 'Data' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should preserve GFM table alignment and phrasing cells', () => {
    assertRoundTrip({
      type: 'root',
      children: [
        {
          type: 'table',
          align: ['left', 'center', 'right'],
          children: [
            {
              type: 'tableRow',
              children: ['A', 'B', 'C'].map((value) => ({
                type: 'tableCell',
                children: [{ type: 'text', value }],
              })),
            },
            {
              type: 'tableRow',
              children: [
                {
                  type: 'tableCell',
                  children: [{ type: 'inlineCode', value: 'a|b' }],
                },
                {
                  type: 'tableCell',
                  children: [
                    {
                      type: 'delete',
                      children: [{ type: 'text', value: 'old' }],
                    },
                  ],
                },
                {
                  type: 'tableCell',
                  children: [{ type: 'text', value: 'x|y' }],
                },
              ],
            },
          ],
        },
      ],
    });
  });
});
