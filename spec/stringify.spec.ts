import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import type { StringifyOptions } from '#stringifier/types';
import type { MdcxRoot } from '#types/ast';

describe('fn:stringify', () => {
  it('should emit namespace-first selectors, canonical spacing and closing assertions', () => {
    const ast: MdcxRoot<string> = {
      type: 'root',
      children: [
        {
          type: 'callout',
          kind: 'notion',
          form: 'block',
          ref: 'notice',
          attributes: { tone: 'info' },
          children: [],
        },
      ],
    };
    expect(
      stringify(ast, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        closingMarkers: 'all',
      }),
    ).toMatch(/:: notion:callout \{ ?tone: info ?\} #notice\n;; #notice/u);
  });

  it.each(['all', 'auto', 'none'] as const)(
    'should preserve an annotated heading under %s closing policy',
    (closingMarkers) => {
      const ast: MdcxRoot = {
        type: 'root',
        children: [
          {
            type: 'heading',
            depth: 2,
            ref: 'heading',
            children: [{ type: 'text', value: 'Title' }],
          },
        ],
      };
      const source = stringify(ast, {
        closingMarkers,
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });
      expect(source).toContain('#heading');
      expect(normalize(parse(source).json())).toEqual(normalize(ast));
    },
  );

  it('should preserve adjacent literal text boundary spaces on the first write', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'text', value: 'hello ' },
            { type: 'text', value: 'world' },
          ],
        },
      ],
    };
    const source = stringify(ast);
    expect(normalize(parse(source).json())).toEqual(normalize(ast));
    expect(stringify(parse(source))).toBe(source);
  });

  it('should preserve inline annotations with typed values and explicit generic identity', () => {
    const ast: MdcxRoot = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'metric',
              kind: 'custom',
              form: 'inline',
              ref: 'revenue',
              attributes: {
                value: 42,
                verified: true,
                unit: null,
                title: '0012',
              },
              children: [
                {
                  type: 'strong',
                  children: [{ type: 'text', value: 'Revenue' }],
                },
              ],
            },
          ],
        },
      ],
    };
    const source = stringify(ast, {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });
    expect(source).toContain(':custom:metric[');
    expect(source).toContain('#revenue');
    expect(
      normalize(parse(source, { defaultNodeKind: 'notion' }).json()),
    ).toEqual(normalize(ast));
  });

  it('should write native row and cell types when types are included', () => {
    const source =
      '| A | B |\n| --- | --- |\n:: common: #row | :: common: #cell x | y |';

    expect(
      stringify(parse(source), {
        includes: ['meta', 'reference', 'attributes', 'closing', 'type'],
      }),
    ).toContain(
      ':: common:row #row\n| :: common:cell #cell x | :: common:cell y |',
    );
  });

  describe('syntax a reader needs', () => {
    it('should encode a line break at a paragraph edge or beside a hard break', () => {
      const text = (value: string) => ({ type: 'text' as const, value });
      const tree: MdcxRoot<string> = {
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              text('\na'),
              { type: 'break' },
              text('\nb\n'),
              { type: 'break' },
              text('c\n'),
            ],
          },
        ],
      };

      const written = stringify(tree);

      expect(written).toBe('&#10;a\\\n&#10;b&#10;\\\nc&#10;');
      expect(normalize(parse(written).json())).toEqual(normalize(tree));
    });

    it('should encode a line break in a heading, a table cell and an annotation label', () => {
      const written = stringify(
        parse(
          '# a&#10;b\n\n| c&#10;d |\n| - |\n\ne :mdcx:mark[f&#10;g]{ k: 1 }\n',
        ),
        { includes: ['type', 'attributes'], defaultNodeKind: 'common' },
      );

      expect(written).toBe(
        '# a&#10;b\n\n| c&#10;d |\n| --- |\n\ne :mdcx:mark[f&#10;g]{ k: 1 }',
      );
    });

    it.each<{
      name: string;
      source: string;
      kind?: string;
      includes?: StringifyOptions['includes'];
    }>([
      {
        name: 'inline HTML after a soft line break',
        source: 'a&#10;<div> b\n',
      },
      {
        name: 'a comment after a soft line break',
        source: 'a&#10;<!-- c --> b\n',
      },
      { name: 'inline HTML before a soft line break', source: '<b>&#10;a\n' },
      {
        name: 'a code span that a backtick fence holds after a soft line break',
        source: 'a&#10;```x``y```\n',
      },
      {
        name: 'a colon after a reference label',
        source: '[x]\\: y\n\n[x]: u\n',
      },
      {
        name: 'a colon after a reference label in a list item',
        source: '- [x]\\: y\n\n[x]: u\n',
      },
      {
        name: 'a colon after a reference label in a quote',
        source: '> [x]\\: y\n\n[x]: u\n',
      },
      {
        name: 'a block of a non-common default kind',
        source: '::note\nx\n;;\n',
        kind: 'custom',
        includes: ['type'],
      },
      {
        name: 'an inline node of a non-common default kind',
        source: ':tag[y]\n',
        kind: 'custom',
        includes: ['type'],
      },
      {
        name: 'a block named with a default kind',
        source: ':: app:note #n\n  x\n',
        kind: 'app',
        includes: ['type', 'reference'],
      },
      {
        name: 'an application list of the default kind',
        source: ':: app:list\nx\n;;\n',
        kind: 'app',
        includes: ['type'],
      },
      {
        name: 'an application paragraph of the default kind',
        source: ':: app:paragraph\nx\n;;\n',
        kind: 'app',
        includes: ['type'],
      },
      {
        name: 'annotated emphasis of the default kind',
        source: 'a :app:[*x*] b\n',
        kind: 'app',
        includes: ['type'],
      },
      {
        name: 'named emphasis of the default kind',
        source: 'a :app:emphasis[x] b\n',
        kind: 'app',
        includes: ['type'],
      },
      {
        name: 'annotated emphasis of a non-common default kind',
        source: 'a :custom:[*x*] b\n',
        kind: 'custom',
        includes: ['type'],
      },
    ])('should keep $name when read back', ({ source, kind, includes }) => {
      const parseOptions = kind === undefined ? {} : { defaultNodeKind: kind };
      const tree = parse(source, parseOptions);
      const written = stringify(tree, {
        ...(includes !== undefined && { includes }),
        ...(kind !== undefined && { defaultNodeKind: kind }),
      });

      expect(normalize(parse(written, parseOptions).json())).toEqual(
        normalize(tree.json()),
      );
    });

    const reference = {
      type: 'linkReference' as const,
      identifier: 'x',
      label: 'x',
      children: [{ type: 'text' as const, value: 'x' }],
    };
    const definition = {
      type: 'definition' as const,
      identifier: 'x',
      label: 'x',
      url: 'http://u',
    };

    it.each<{
      name: string;
      lead: Array<{ type: 'text'; value: string }>;
      follower: Record<string, unknown>;
      options: StringifyOptions;
      expected: string;
      referenceType: 'shortcut' | 'collapsed';
    }>([
      {
        name: 'an application node at a paragraph start in collapsed form',
        lead: [],
        follower: {
          type: 'tag',
          kind: 'custom',
          form: 'inline',
          children: [{ type: 'text', value: 'y' }],
        },
        options: {
          includes: ['meta', 'type', 'reference', 'attributes'],
          defaultNodeKind: 'common',
        },
        expected: '[x][]:custom:tag[y]\n\n[x]: http://u',
        referenceType: 'collapsed',
      },
      {
        name: 'an annotated node at a paragraph start in collapsed form',
        lead: [],
        follower: {
          type: 'emphasis',
          ref: 'r',
          children: [{ type: 'text', value: 'e' }],
        },
        options: {},
        expected: '[x][]:[*e*]#r\n\n[x]: http://u',
        referenceType: 'collapsed',
      },
      {
        name: 'an annotated node after other text as a shortcut',
        lead: [{ type: 'text', value: 'a ' }],
        follower: {
          type: 'emphasis',
          ref: 'r',
          children: [{ type: 'text', value: 'e' }],
        },
        options: {},
        expected: 'a [x]:[*e*]#r\n\n[x]: http://u',
        referenceType: 'shortcut',
      },
    ])(
      'should write a shortcut reference before $name',
      ({ lead, follower, options, expected, referenceType }) => {
        const write = (type: 'shortcut' | 'collapsed') =>
          ({
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [
                  ...lead,
                  { ...reference, referenceType: type },
                  follower,
                ],
              },
              definition,
            ],
          }) as MdcxRoot<string>;
        const parseOptions =
          options.defaultNodeKind === undefined
            ? {}
            : { defaultNodeKind: options.defaultNodeKind };

        const written = stringify(write('shortcut'), options);

        expect(written).toBe(expected);
        expect(normalize(parse(written, parseOptions).json())).toEqual(
          normalize(write(referenceType)),
        );
      },
    );

    const typed: StringifyOptions = {
      includes: ['type', 'attributes'],
      defaultNodeKind: 'common',
    };

    it.each<{
      name: string;
      source: string;
      options?: StringifyOptions;
      expected: string;
    }>([
      {
        name: 'no classification for nodes of the default kind',
        source:
          ':: mdcx:hit { line: 4 }\n  The :mdcx:mark[lease]{ term: 0 } must be held, (now) *at once*.\n',
        options: typed,
        expected:
          ':: mdcx:hit { line: 4 }\n  The :mdcx:mark[lease]{ term: 0 } must be held, (now) *at once*.',
      },
      {
        name: 'no classification for list items of the default kind',
        source: '- a\n- b\n',
        options: typed,
        expected: '- a\n- b',
      },
      {
        name: 'unannotated phrasing plainly under a non-common default kind',
        source: 'a *e* [l](u) `c` b\n',
        options: { includes: ['type'], defaultNodeKind: 'custom' },
        expected: ':: common:\na *e* [l](u) `c` b',
      },
      {
        name: 'a period escaped only after a leading number',
        source: 'One. Two 3. four\n\n1\\. not a list\n\n2\\) nor this\n',
        expected: 'One. Two 3. four\n\n1\\. not a list\n\n2\\) nor this',
      },
      {
        name: 'a soft line break in a paragraph',
        source: 'a\nb\n',
        expected: 'a\nb',
      },
      {
        name: 'a soft line break in a list item',
        source: '+ *first*\n  rest of item\n',
        expected: '- *first*\n  rest of item',
      },
      {
        name: 'a soft line break in a blockquote',
        source: '> a\n> b\n',
        expected: '> a\n> b',
      },
      {
        name: 'a line after a soft break that would open a block',
        source: 'a\n\\- b\n\n1\n2\\. c\n',
        expected: 'a\n\\- b\n\n1\n2\\. c',
      },
      {
        name: 'spaces and a second line break beside a soft break as entities',
        source: 'a\n&#32;b&#32;\nc\n&#10;d\n',
        expected: 'a\n&#32;b&#32;\nc\n&#10;d',
      },
      {
        name: 'punctuation that would open inline syntax beside the next node',
        source: 'a\\![b](u) c! [d](u) e\\:[f](u) g\\:x\\:[h](u)\n',
        expected: String.raw`a\![b](u) c! [d](u) e\:[f](u) g\:x\:[h](u)`,
      },
      {
        name: 'punctuation that opens inline syntax and the same punctuation that does not',
        source:
          'a \\&amp; & b \\;\\; c; d \\*e\\* f\\_g\\_ \\<h> i\\::j k: l\n',
        expected: String.raw`a \&amp; & b \;\; c; d \*e\* f\_g\_ \<h> i\::j k: l`,
      },
      {
        name: 'text after a reference that would extend it',
        source: '[a]\\(b) *c*\\{d}\n\n[a]: u\n',
        expected: '[a]\\(b) *c*\\{d}\n\n[a]: u',
      },
      {
        name: 'line openers escaped only at a line start',
        source:
          '\\# a # b \\#\n\n\\> c > d\n\n\\+ e + f\n\n\\$$g$$ $$h$$\n\ni\n\\= j = k\n',
        expected:
          '\\# a # b \\#\n\n\\> c > d\n\n\\+ e + f\n\n\\$$g$$ $$h$$\n\ni\n\\= j = k',
      },
      {
        name: 'a heading whose text ends like a closing sequence',
        source: '# a \\#\n\n# C#\n',
        expected: '# a \\#\n\n# C#',
      },
    ])('should write $name', ({ source, options, expected }) => {
      const document = parse(source);

      const written = stringify(document, options);

      expect(written).toBe(expected);
      expect(normalize(parse(written).json())).toEqual(
        normalize(document.json()),
      );
    });
  });
});
