import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify, stringifyInlineContent } from '#stringify';

import { normalize } from '#tree';

import type { StringifyOptions } from '#stringifier/types';

import type { MdcxFlowContent, MdcxPhrasingContent } from '#types/ast';

const FLOW_CASES: MdcxFlowContent[] = [
  { type: 'paragraph', children: [] },
  { type: 'list', children: [] },
  {
    type: 'list',
    ordered: false,
    start: 3,
    children: [{ type: 'listItem', children: [] }],
  },
  { type: 'code', value: 'line\rbreak' },
  { type: 'code', value: 'x', lang: 'two words' },
  { type: 'code', value: 'x', meta: 'without-language' },
  { type: 'code', value: 'x', lang: '' },
  { type: 'code', value: 'x', lang: 'nul\0' },
  {
    type: 'list',
    spread: true,
    children: [{ type: 'listItem', children: [] }],
  },
  {
    type: 'list',
    spread: false,
    children: [{ type: 'listItem', spread: true, children: [] }],
  },
  { type: 'code', value: 'x', lang: 'js', meta: '' },
  { type: 'math', value: 'a\nb' },
  { type: 'math', value: 'a$$b' },
  { type: 'math', value: 'x', meta: 'unsupported' },
  { type: 'html', value: 'plain text' },
  { type: 'table', children: [] },
  {
    type: 'table',
    children: [
      {
        type: 'tableRow',
        children: [
          {
            type: 'tableCell',
            children: [{ type: 'html', value: '<span\nclass=x>' }],
          },
        ],
      },
    ],
  },
  { type: 'definition', identifier: 'target', label: 'different', url: '/x' },
  { type: 'definition', identifier: 'x'.repeat(1000), url: '/x' },
  { type: 'definition', identifier: 'x\\', url: '/x' },
  { type: 'definition', identifier: 'x[y', url: '/x' },
  {
    type: 'table',
    align: ['left', 'right'],
    children: [
      { type: 'tableRow', children: [{ type: 'tableCell', children: [] }] },
    ],
  },
];

const INLINE_CASES: MdcxPhrasingContent[] = [
  {
    type: 'linkReference',
    identifier: 'target',
    label: 'different',
    referenceType: 'full',
    children: [{ type: 'text', value: 'label' }],
  },
  {
    type: 'imageReference',
    identifier: 'target',
    label: 'different',
    referenceType: 'full',
    alt: 'label',
  },
  { type: 'text', value: '', ref: 'empty' },
  { type: 'inlineMath', value: 'x' },
  { type: 'inlineCode', value: 'a\0b' },
  { type: 'html', value: '<b>', ref: 'html' },
  { type: 'emphasis', children: [] },
  { type: 'html', value: 'plain text' },
  { type: 'text', value: '\0' },
  {
    type: 'link',
    url: 'line\nbreak',
    children: [{ type: 'text', value: 'label' }],
  },
  { type: 'image', url: 'nul\0byte', alt: 'label' },
  {
    type: 'linkReference',
    identifier: 'x',
    label: 'line\nbreak',
    referenceType: 'full',
    children: [{ type: 'text', value: 'label' }],
  },
];

describe('writer representability', () => {
  it('should enforce the UTF-8 front-matter output budget', () => {
    expect(() =>
      stringify({
        type: 'root',
        attributes: { description: '😀'.repeat(16_384) },
        children: [],
      }),
    ).toThrow();
  });

  it('should reject document application metadata in commonmark output', () => {
    expect(() =>
      stringify(
        { type: 'page', kind: 'notion', form: 'document', children: [] },
        { profile: 'commonmark' },
      ),
    ).toThrow();
  });

  it.each([
    { legacy: true },
    { profile: 'unsupported' },
    { closingMarkers: 'unsupported' },
    { defaultNodeKind: 'not a kind' },
    { defaultNodeKind: 1 },
  ])('should reject unsupported runtime options %j', (options) => {
    expect(() =>
      stringify({ type: 'root', children: [] }, options as StringifyOptions),
    ).toThrow();
  });

  it('should preserve adjacent distinct quotes in the commonmark profile', () => {
    const tree = {
      type: 'root' as const,
      children: [
        { type: 'blockquote' as const, children: [] },
        { type: 'blockquote' as const, children: [] },
      ],
    };
    const output = stringify(tree, { profile: 'commonmark' });
    const reparsed = parse(output, { profile: 'commonmark' }).json();

    expect(normalize(reparsed)).toEqual(normalize(tree));
    expect(stringify(reparsed, { profile: 'commonmark' })).toBe(output);
  });

  it('should serialize empty and recursively formatted standalone phrasing', () => {
    expect(stringifyInlineContent([])).toBe('');
    expect(
      stringifyInlineContent(
        [{ type: 'strong', children: [{ type: 'inlineCode', value: 'x' }] }],
        { profile: 'commonmark' },
      ),
    ).toBe('**`x`**');
  });

  it.each<MdcxPhrasingContent>([
    { type: 'note', kind: 'custom', form: 'inline', children: [] },
    { type: 'delete', children: [{ type: 'text', value: 'removed' }] },
    { type: 'text', ref: 'identified', value: 'text' },
  ])(
    'should reject extension-only standalone phrasing $type in commonmark',
    (node) => {
      expect(() =>
        stringifyInlineContent([node], { profile: 'commonmark' }),
      ).toThrow();
    },
  );

  it.each(FLOW_CASES)(
    'should reject unrepresentable flow literal $type $value',
    (node) => {
      expect(() => stringify({ type: 'root', children: [node] })).toThrow();
    },
  );

  it.each(INLINE_CASES)(
    'should reject unrepresentable phrasing $type',
    (node) => {
      expect(() =>
        stringify({
          type: 'root',
          children: [{ type: 'paragraph', children: [node] }],
        }),
      ).toThrow();
    },
  );

  it.each<MdcxFlowContent>([
    {
      type: 'list',
      children: [{ type: 'listItem', checked: false, children: [] }],
    },
    { type: 'math', value: 'x' },
    {
      type: 'table',
      children: [
        { type: 'tableRow', children: [{ type: 'tableCell', children: [] }] },
      ],
    },
    { type: 'note', kind: 'custom', form: 'block', children: [] },
    { type: 'paragraph', kind: 'custom', form: 'block', children: [] },
    {
      type: 'paragraph',
      ref: 'identified',
      children: [{ type: 'text', value: 'Body' }],
    },
  ])(
    'should reject extension-only flow $type under commonmark output',
    (node) => {
      expect(() =>
        stringify(
          { type: 'root', children: [node] },
          { profile: 'commonmark' },
        ),
      ).toThrow();
    },
  );
});
