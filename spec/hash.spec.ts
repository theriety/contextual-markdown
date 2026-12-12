import { describe, expect, it } from 'vitest';

import { diff } from '#diff';
import { hash } from '#hash';
import { Mdcx } from '#mdcx';
import { parse } from '#parse';
import { stringify } from '#stringify';

import type { MdcxRoot, Paragraph } from '#types';

const TAG = /^mdcx-c1:sha256:[0-9a-f]{64}$/;

/**
 * hashes the node carrying a reference
 * @param source document source
 * @param ref reference of the node to hash
 * @returns the node hash
 */
function hashRef(source: string, ref: string): string {
  const node = parse(source).get(ref);

  if (!node) {
    throw new Error(`Missing fixture node ${ref}`);
  }

  return hash(node);
}

/**
 * builds a one-paragraph plain tree
 * @param children inline children of the paragraph
 * @returns the document tree
 */
function paragraphTree(children: Paragraph['children']): MdcxRoot {
  return { type: 'root', children: [{ type: 'paragraph', children }] };
}

/**
 * builds a document holding one empty application block
 * @param ref reference of the block
 * @returns the document tree
 */
function noteTree(ref: string): MdcxRoot<string> {
  return {
    type: 'root',
    children: [
      { type: 'note', kind: 'notion', form: 'block', ref, children: [] },
    ],
  };
}

const RICH = `---
kind: notion
type: page
ref: doc-1
meta: {zeta: 1, alpha: {y: -0, x: [2, 1]}}
---

# Title :person[Alice]{role: lead, team: core}#m1

Some *emphasis* and [link](https://example.com "")

[ref]: https://example.com

| a |
| --- |
| b |

![](img.png)
`;

describe('fn:hash', () => {
  describe('regression pins', () => {
    it('should keep the digest of a rich document stable', () => {
      expect(hash(parse(RICH))).toBe(
        'mdcx-c1:sha256:320c3d33ee6a5e64a91a4946e29574673074352c5b3cc34a102cd2a1b8adb28f',
      );
    });

    it('should keep the digest of an inline node stable', () => {
      expect(hashRef(RICH, 'm1')).toBe(
        'mdcx-c1:sha256:22893fbdba04e413257414e2bcdcafea23998f16945194983c391ba8b6685351',
      );
    });

    it('should keep the digest of a plain paragraph stable', () => {
      expect(hash(parse('Hello'))).toBe(
        'mdcx-c1:sha256:78926ff798cc5c0412bc6ad67805d22bcf1ec618fdf496bfa7a9016e92cd57ea',
      );
    });
  });

  describe('version tag', () => {
    it('should tag the digest with the normalizer version and algorithm', () => {
      expect(hash(parse('Hello'))).toMatch(TAG);
    });

    it('should tag nodes and inline annotations the same way', () => {
      const document = parse(':person[Alice]#mention-1');

      expect(hash(document)).toMatch(TAG);
      expect(hashRef(':person[Alice]#mention-1', 'mention-1')).toMatch(TAG);
    });
  });

  describe('formatting stability', () => {
    it.each([
      ['emphasis marker', '*word*', '_word_'],
      ['heading style', '# Title', 'Title\n=====\n'],
      ['bullet marker', '* one\n* two', '- one\n- two'],
      ['blank lines', 'One\n\nTwo', 'One\n\n\n\nTwo'],
      ['code fence marker', '```js\nlet a;\n```', '~~~js\nlet a;\n~~~'],
    ])('should ignore a %s difference', (_label, left, right) => {
      expect(hash(parse(left))).toBe(hash(parse(right)));
    });

    it('should hash a document the same after a stringify round trip', () => {
      const document = parse(
        ':: notion:callout {tone: info} #intro\n  Remember *this* with :person[Alice]{role: lead}#m1.\n;; #intro',
      );

      expect(
        hash(
          parse(
            stringify(document, {
              includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
            }),
          ),
        ),
      ).toBe(hash(document));
    });

    it('should ignore the surrounding block spacing of an annotation header', () => {
      const tight = '::notion:callout{tone: info}#intro\n  Body\n;; #intro';
      const spaced =
        '::  notion:callout  {tone: info}  #intro\n  Body\n;; #intro';

      expect(hashRef(tight, 'intro')).toBe(hashRef(spaced, 'intro'));
    });

    it('should treat an all-null table align as the default', () => {
      const table = (align?: null[]): MdcxRoot => ({
        type: 'root',
        children: [
          {
            type: 'table',
            ...(align && { align }),
            children: [
              {
                type: 'tableRow',
                children: [
                  {
                    type: 'tableCell',
                    children: [{ type: 'text', value: 'a' }],
                  },
                ],
              },
            ],
          },
        ],
      });

      expect(hash(table([null]))).toBe(hash(table()));
      const parsed = parse('| a |\n| --- |\n| a |');
      const stripped = Mdcx.fromJson(
        JSON.parse(JSON.stringify(parsed), (key, value: unknown) =>
          key === 'align' ? undefined : value,
        ),
      );

      expect(hash(parsed)).toBe(hash(stripped));
      expect(diff(table([null]), table()).operations).toEqual([]);
    });

    it('should coalesce adjacent plain text as the stringifier does', () => {
      const split = paragraphTree([
        { type: 'text', value: 'Hel' },
        { type: 'text', value: 'lo' },
      ]);
      const joined = paragraphTree([{ type: 'text', value: 'Hello' }]);

      expect(hash(split)).toBe(hash(joined));
    });

    it('should treat omitted optional fields as their canonical defaults', () => {
      const bare = paragraphTree([
        {
          type: 'link',
          url: 'https://example.com',
          children: [{ type: 'text', value: 'x' }],
        },
      ]);
      const explicit = paragraphTree([
        {
          type: 'link',
          url: 'https://example.com',
          title: null,
          children: [{ type: 'text', value: 'x' }],
        },
      ]);

      expect(hash(bare)).toBe(hash(explicit));
    });
  });

  describe('position stability', () => {
    it('should ignore source positions of a block', () => {
      const alone = ':: notion:callout #intro\n  Body\n;; #intro';
      const shifted = `# Heading\n\nLead paragraph.\n\n${alone}\n\nTrailer.`;

      expect(hashRef(alone, 'intro')).toBe(hashRef(shifted, 'intro'));
    });

    it('should ignore source positions of an inline annotation', () => {
      const alone = ':person[Alice]#mention-1';
      const shifted =
        'Some leading words and then :person[Alice]#mention-1 here.';

      expect(hashRef(alone, 'mention-1')).toBe(hashRef(shifted, 'mention-1'));
    });

    it('should hash a node the same inside a different parent', () => {
      const inHeading = '# Hi :person[Alice]#m1';
      const inParagraph = 'Hi :person[Alice]#m1';

      expect(hashRef(inHeading, 'm1')).toBe(hashRef(inParagraph, 'm1'));
    });

    it('should hash a document the same with or without ranges', () => {
      const document = parse('# Title\n\nBody');
      const stripped = Mdcx.fromJson(
        JSON.parse(JSON.stringify(document), (key, value: unknown) =>
          key === 'range' ? undefined : value,
        ),
      );

      expect(hash(stripped)).toBe(hash(document));
    });
  });

  describe('attribute order independence', () => {
    it('should ignore the order of inline attributes', () => {
      expect(hashRef(':person[Alice]{role: lead, team: core}#m1', 'm1')).toBe(
        hashRef(':person[Alice]{team: core, role: lead}#m1', 'm1'),
      );
    });

    it('should ignore the order of nested attribute keys', () => {
      expect(
        hashRef(':person[A]{meta: {a: 1, b: [1, {x: 1, y: 2}]}}#m1', 'm1'),
      ).toBe(
        hashRef(':person[A]{meta: {b: [1, {y: 2, x: 1}], a: 1}}#m1', 'm1'),
      );
    });

    it('should keep the order of attribute sequences significant', () => {
      expect(hashRef(':person[A]{tags: [a, b]}#m1', 'm1')).not.toBe(
        hashRef(':person[A]{tags: [b, a]}#m1', 'm1'),
      );
    });

    it('should ignore the order of document front matter attributes', () => {
      const left =
        '---\nkind: notion\ntype: page\nauthor: A\nlang: en\n---\n\nBody';
      const right =
        '---\nlang: en\nauthor: A\ntype: page\nkind: notion\n---\n\nBody';

      expect(hash(parse(left))).toBe(hash(parse(right)));
    });
  });

  describe('meaning changes', () => {
    const base =
      ':: notion:callout {tone: info} #intro\n  Remember *this*.\n;; #intro';

    it.each([
      [
        'an attribute value',
        ':: notion:callout {tone: warn} #intro\n  Remember *this*.\n;; #intro',
      ],
      [
        'an added attribute',
        ':: notion:callout {tone: info, icon: x} #intro\n  Remember *this*.\n;; #intro',
      ],
      [
        'a removed attribute',
        ':: notion:callout #intro\n  Remember *this*.\n;; #intro',
      ],
      [
        'a text edit',
        ':: notion:callout {tone: info} #intro\n  Remember *that*.\n;; #intro',
      ],
      [
        'a formatting node change',
        ':: notion:callout {tone: info} #intro\n  Remember **this**.\n;; #intro',
      ],
      [
        'an added child',
        ':: notion:callout {tone: info} #intro\n  Remember *this*.\n\n  More.\n;; #intro',
      ],
      ['a removed child', ':: notion:callout {tone: info} #intro\n;; #intro'],
      [
        'a reordered child',
        ':: notion:callout {tone: info} #intro\n  More.\n\n  Remember *this*.\n;; #intro',
      ],
      [
        'a classification',
        ':: notion:note {tone: info} #intro\n  Remember *this*.\n;; #intro',
      ],
      [
        'a namespace',
        ':: other:callout {tone: info} #intro\n  Remember *this*.\n;; #intro',
      ],
    ])('should change when the node has %s', (_label, changed) => {
      expect(hashRef(changed, 'intro')).not.toBe(hashRef(base, 'intro'));
    });

    it('should change when only the reference changes', () => {
      expect(hash(noteTree('a'))).not.toBe(hash(noteTree('b')));
    });

    it('should change when a deeply nested text changes', () => {
      expect(hash(parse('> - a\n>   - b\n>     - c'))).not.toBe(
        hash(parse('> - a\n>   - b\n>     - d')),
      );
    });

    it('should change when a list ordering or start changes', () => {
      expect(hash(parse('1. a\n2. b'))).not.toBe(hash(parse('- a\n- b')));
      expect(hash(parse('1. a\n2. b'))).not.toBe(hash(parse('3. a\n4. b')));
    });

    it('should tell apart text that only differs in whitespace', () => {
      expect(hash(parse('a b'))).not.toBe(hash(parse('a  b')));
    });
  });

  describe('inline annotations', () => {
    it('should change when the inline phrasing, attributes or kind change', () => {
      const base = hashRef(':notion:person[Alice]{role: lead}#m1', 'm1');

      expect(hashRef(':notion:person[Alicia]{role: lead}#m1', 'm1')).not.toBe(
        base,
      );
      expect(hashRef(':notion:person[Alice]{role: dev}#m1', 'm1')).not.toBe(
        base,
      );
      expect(hashRef(':other:person[Alice]{role: lead}#m1', 'm1')).not.toBe(
        base,
      );
      expect(
        hashRef(':notion:person[**Alice**]{role: lead}#m1', 'm1'),
      ).not.toBe(base);
    });

    it('should hash only the annotation, not its sibling text', () => {
      expect(hashRef('One :person[Alice]#m1 two', 'm1')).toBe(
        hashRef('Completely different :person[Alice]#m1 words', 'm1'),
      );
    });

    it('should change a containing block when an inline annotation changes', () => {
      expect(hash(parse('See :person[Alice]{role: lead}#m1.'))).not.toBe(
        hash(parse('See :person[Alice]{role: dev}#m1.')),
      );
    });
  });

  describe('inputs', () => {
    it('should hash a wrapped document and its plain tree identically', () => {
      const document = parse('# Title\n\nBody');

      expect(hash(document.json())).toBe(hash(document));
    });

    it('should not mutate the hashed node', () => {
      const tree = paragraphTree([
        { type: 'text', value: 'Hel' },
        { type: 'text', value: 'lo' },
      ]);
      const before = structuredClone(tree);

      hash(tree);

      expect(tree).toEqual(before);
    });

    it('should reject a value that is not a valid node', () => {
      expect(() => hash({ type: 'bogus' })).toThrow(
        expect.objectContaining({ code: 'MDCX_AST_INVALID' }),
      );
    });
  });
});
