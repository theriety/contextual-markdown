import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { normalize } from '#tree';

describe('block annotation ownership', () => {
  it('should annotate only the first item while preserving subsequent list siblings', () => {
    const tree = parse(
      ':: common:item#first\n  - one\n  - two\n;; #first',
    ).json();
    const list = tree.children.at(0);

    expect(list).toMatchObject({
      type: 'list',
      children: [
        {
          type: 'listItem',
          ref: 'first',
          children: [
            { type: 'paragraph', children: [{ type: 'text', value: 'one' }] },
          ],
        },
        {
          type: 'listItem',
          children: [
            { type: 'paragraph', children: [{ type: 'text', value: 'two' }] },
          ],
        },
      ],
    });
    expect(normalize(tree)).not.toHaveProperty('children.0.ref');
    expect(normalize(tree)).not.toHaveProperty('children.0.children.1.ref');
  });

  it('should keep an outer list closer owned by the list around an empty annotated item [R09]', () => {
    expect(
      parse(':: common:#list\n  :: common:item#item\n  - \n;; #list').json(),
    ).toMatchObject({
      children: [
        {
          type: 'list',
          ref: 'list',
          children: [{ type: 'listItem', ref: 'item', children: [] }],
        },
      ],
    });
  });

  it.each([
    [
      'identity',
      ':: common:#outer\n:: common:#inner\ntext\n;; #inner\n;; #outer',
    ],
    [
      'duplicate identity',
      ':: common:#same\n:: common:#same\ntext\n;; #same\n;; #same',
    ],
    [
      'attributes',
      ':: common: {outer: true}\n:: common: {inner: true}\ntext\n;;\n;;',
    ],
    ['namespace', ':: notion:\n:: another:\ntext\n;;\n;;'],
  ])(
    'should reject stacked envelopes that overwrite target %s',
    (_, source) => {
      const transformed: string[] = [];

      expect(() =>
        parse(source, {
          onNode: (node) => {
            transformed.push(node.type);

            return null;
          },
        }),
      ).toThrow(expect.objectContaining({ code: 'MDCX_SYNTAX_INVALID' }));
      expect(transformed).toEqual([]);
    },
  );

  it('should preserve inner metadata when an outer envelope has no declarations', () => {
    expect(
      parse(
        ':: {}\n:: notion: {audit: true}#inner\ntext\n;; #inner\n;;',
      ).json(),
    ).toMatchObject({
      children: [
        {
          type: 'paragraph',
          kind: 'notion',
          ref: 'inner',
          attributes: { audit: true },
          children: [{ type: 'text', value: 'text' }],
        },
      ],
    });
  });

  it('should attach outer metadata when the inner envelope is empty', () => {
    expect(
      parse(
        ':: notion: {audit: true}#outer\n:: {}\ntext\n;;\n;; #outer',
      ).json(),
    ).toMatchObject({
      children: [
        {
          type: 'paragraph',
          kind: 'notion',
          ref: 'outer',
          attributes: { audit: true },
          children: [{ type: 'text', value: 'text' }],
        },
      ],
    });
  });
});
