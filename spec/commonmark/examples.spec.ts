import { describe, expect, it } from 'vitest';

import { diff, parse, stringify } from '#index';
import { parseInlineContent } from '#parse';
import { stringifyInlineContent } from '#stringify';
import { getTextContent, isNativeNode, normalize, validateTree } from '#tree';

describe('documented public API examples [R37]', () => {
  it('should report a heading text edit against both document snapshots', () => {
    const before = parse(':: common:#welcome # Hello ;;').json();
    const after = parse(':: common:#welcome # Hello, world! ;;').json();
    const changes = diff(before, after);

    expect(changes.summary).toEqual({
      inserts: 0,
      deletes: 0,
      updates: 1,
      moves: 0,
    });
    expect(changes.operations).toMatchObject([
      {
        type: 'update',
        sourcePath: ['children', 0, 'children', 0],
        targetPath: ['children', 0, 'children', 0],
        from: { value: 'Hello' },
        to: { value: 'Hello, world!' },
      },
    ]);
    expect(normalize(parse(stringify(after)).json())).toEqual(normalize(after));
  });

  it('should preserve an application document and directly identified native heading', () => {
    const ast = parse(
      '---\nkind: notion\ntype: page\nref: page-1\ntags: [guide, reference]\n---\n:: common:#section-1\n  # Introduction\n;; #section-1\n\nThis is **important**.',
    ).json();

    expect(normalize(ast)).toMatchObject({
      type: 'page',
      kind: 'notion',
      form: 'document',
      ref: 'page-1',
      attributes: { tags: ['guide', 'reference'] },
      children: [
        {
          type: 'heading',
          depth: 1,
          ref: 'section-1',
          children: [{ type: 'text', value: 'Introduction' }],
        },
        {
          type: 'paragraph',
          children: [
            { type: 'text' },
            { type: 'strong', children: [{ value: 'important' }] },
            { type: 'text' },
          ],
        },
      ],
    });
    expect(isNativeNode(ast.children.at(0)!)).toBe(true);
    expect(
      normalize(
        parse(
          stringify(ast, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(normalize(ast));
  });

  it('should resolve application defaults before transforming a complete node', () => {
    const ast = parse(':: callout {tone: info}\n  Remember this.', {
      defaultNodeKind: 'notion',
      onNode: (node) =>
        node.kind === 'notion' && node.type === 'callout'
          ? { ...node, attributes: { ...node.attributes, reviewed: true } }
          : undefined,
    }).json();

    expect(ast.children.at(0)).toMatchObject({
      type: 'callout',
      kind: 'notion',
      form: 'block',
      attributes: { tone: 'info', reviewed: true },
      children: [
        {
          type: 'paragraph',
          kind: 'notion',
          children: [{ value: 'Remember this.' }],
        },
      ],
    });
    expect(
      normalize(
        parse(
          stringify(ast, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(normalize(ast));
  });

  it('should transform native text while retaining separately configured document metadata', () => {
    const ast = parse(
      '---\nkind: notion\ntype: page\nref: page-1\n---\n# Draft',
      {
        document: { attributes: { owner: 'editor' } },
        onNode: (node) =>
          isNativeNode(node) && node.type === 'text' && node.value === 'Draft'
            ? { ...node, value: 'Published' }
            : undefined,
      },
    ).json();

    expect(ast).toMatchObject({
      type: 'page',
      kind: 'notion',
      ref: 'page-1',
      attributes: { owner: 'editor' },
    });
    expect(getTextContent(ast)).toBe('Published');
    expect(
      normalize(
        parse(
          stringify(ast, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(normalize(ast));
  });

  it('should retain recursive claim content through the inline API', () => {
    const nodes = parseInlineContent(
      ':claim[Read **carefully** and [the specification](https://spec.commonmark.org/)]#claim-1',
    );
    const source = stringifyInlineContent(nodes, {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });

    expect(nodes).toMatchObject([
      {
        type: 'claim',
        kind: 'custom',
        form: 'inline',
        ref: 'claim-1',
        children: [
          { type: 'text', value: 'Read ' },
          { type: 'strong', children: [{ value: 'carefully' }] },
          { type: 'text', value: ' and ' },
          { type: 'link', url: 'https://spec.commonmark.org/' },
        ],
      },
    ]);
    expect(
      stringifyInlineContent(parseInlineContent(source), {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      }),
    ).toBe(source);
  });

  it('should preserve item grouping and row and cell identities', () => {
    const ast = parse(
      ':: {reviewed: true}#first - First ;;\n- Second\n\n| Name | State |\n| --- | --- |\n:: common:#row | :: common:#cell Alice ;; | Ready | ;;',
    ).json();

    expect(ast.children).toMatchObject([
      {
        type: 'list',
        children: [
          { type: 'listItem', ref: 'first', attributes: { reviewed: true } },
          { type: 'listItem' },
        ],
      },
      {
        type: 'table',
        children: [
          { type: 'tableRow' },
          {
            type: 'tableRow',
            ref: 'row',
            children: [
              { type: 'tableCell', ref: 'cell' },
              { type: 'tableCell' },
            ],
          },
        ],
      },
    ]);
    expect(
      normalize(
        parse(
          stringify(ast, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(normalize(ast));
  });

  it('should validate and serialize external literal syntax without activating it', () => {
    const value: unknown = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [{ type: 'text', value: 'Literal **text**' }],
        },
      ],
    };
    validateTree(value);

    expect(normalize(parse(stringify(value)).json())).toEqual(normalize(value));
    expect(getTextContent(value)).toBe('Literal **text**');
  });
});

describe('mixed node transformation scope [R38]', () => {
  it('should visit code table layout and empty annotations once in bottom-up order', () => {
    const visited: string[] = [];
    const source =
      'Text\n\n```js\n:literal[code]\n```\n\n| Head |\n| --- |\n| Cell |\n\n:: notion:layout#layout\n  :: notion:column {ratio: 2}#column\n    Body\n  ;; #column\n;; #layout\n\n:: custom:marker#empty\n;; #empty';
    const ast = parse(source, {
      onNode: (node) => {
        visited.push(node.type);

        return undefined;
      },
    }).json();

    expect(visited).toEqual([
      'text',
      'paragraph',
      'code',
      'text',
      'tableCell',
      'tableRow',
      'text',
      'tableCell',
      'tableRow',
      'table',
      'text',
      'paragraph',
      'column',
      'layout',
      'marker',
      'root',
    ]);
    expect(ast.children).toMatchObject([
      { type: 'paragraph' },
      { type: 'code', value: ':literal[code]', lang: 'js' },
      { type: 'table' },
      {
        type: 'layout',
        ref: 'layout',
        children: [{ type: 'column', ref: 'column', attributes: { ratio: 2 } }],
      },
      { type: 'marker', ref: 'empty', children: [] },
    ]);
    expect(normalize(ast)).toEqual(normalize(parse(source).json()));
    expect(
      normalize(
        parse(
          stringify(ast, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(normalize(ast));
  });
});
