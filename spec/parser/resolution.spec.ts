import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import type { NodeKindResolutionContext } from '#parser/types';

describe('fn:parse', () => {
  describe('namespace resolution and transformations', () => {
    it('should expose every constructed node to onNode exactly once in bottom-up order', () => {
      const types: string[] = [];
      parse('# Heading\n\nParagraph', {
        onNode: (node) => {
          types.push(node.type);

          return undefined;
        },
      }).json();
      expect(types).toEqual(['text', 'heading', 'text', 'paragraph', 'root']);
    });

    it('should preserve identity and attributes when a hook retains its node', () => {
      expect(
        parse(':: notion:callout {tone: info}#a\n  Text', {
          onNode: () => undefined,
        }).json(),
      ).toMatchObject({
        children: [
          {
            type: 'callout',
            kind: 'notion',
            ref: 'a',
            attributes: { tone: 'info' },
          },
        ],
      });
    });

    it('should validate duplicate identities introduced by transformations', () => {
      expect(() =>
        parse(':: note#a\n;;\n:: note#b', {
          onNode: (node) =>
            node.type === 'note' ? { ...node, ref: 'same' } : undefined,
        }),
      ).toThrow();
    });

    it('should reject removing the document root', () => {
      expect(() => parse('', { onNode: () => null })).toThrow();
    });

    it('should classify native blocks while retaining native fields and phrasing', () => {
      expect(
        parse('## Title', { defaultNodeKind: 'notion' }).json(),
      ).toMatchObject({
        type: 'root',
        children: [
          {
            type: 'heading',
            kind: 'notion',
            form: 'block',
            depth: 2,
            children: [{ type: 'text', value: 'Title' }],
          },
        ],
      });
    });

    it('should resolve each construct independently without parent inheritance', () => {
      expect(parse(':: notion:callout\n  :status[Ready]').json()).toMatchObject(
        {
          children: [
            {
              kind: 'notion',
              children: [{ children: [{ kind: 'custom', type: 'status' }] }],
            },
          ],
        },
      );
    });

    it('should prioritize explicit selectors over the resolver and default', () => {
      const contexts: NodeKindResolutionContext[] = [];
      const ast = parse(':: custom:note\n;;', {
        defaultNodeKind: 'notion',
        resolveNodeKind: (context) => {
          contexts.push(context);

          return 'github';
        },
      }).json();
      expect({ ast, contexts }).toMatchObject({
        ast: { children: [{ type: 'note', kind: 'custom' }] },
        contexts: [],
      });
    });

    it('should use resolver determination before default and undefined as fallback', () => {
      expect(
        parse(':issue[Fix]{provider: github} :status[Ready]', {
          defaultNodeKind: 'notion',
          resolveNodeKind: ({ type, attributes }) =>
            type === 'issue' && attributes.provider === 'github'
              ? 'github'
              : undefined,
        }).json(),
      ).toMatchObject({
        children: [
          {
            kind: 'notion',
            children: [
              {
                type: 'issue',
                kind: 'github',
                attributes: { provider: 'github' },
              },
              { type: 'text', value: ' ' },
              { type: 'status', kind: 'notion' },
            ],
          },
        ],
      });
    });

    it('should provide deeply frozen semantic attributes to the resolver', () => {
      const inputs: boolean[] = [];
      parse(':note[X]{data: {values: [1, 2]}}', {
        resolveNodeKind: ({ type, attributes }) => {
          if (type === 'note') {
            inputs.push(
              Object.isFrozen(attributes),
              Object.isFrozen(attributes.data),
            );
          }

          return undefined;
        },
      }).json();
      expect(inputs).toEqual([true, true]);
    });

    it('should reject invalid configured namespaces before parsing empty source', () => {
      expect(() => parse('', { defaultNodeKind: '' })).toThrow();
    });

    it('should report invalid resolver results rather than falling through', () => {
      expect(() =>
        parse(':note[X]', {
          defaultNodeKind: 'notion',
          resolveNodeKind: () => '',
        }),
      ).toThrow();
    });

    it('should report resolver exceptions rather than falling through', () => {
      expect(() =>
        parse(':note[X]', {
          resolveNodeKind: () => {
            throw new Error('classification failed');
          },
        }),
      ).toThrow();
    });

    it('should transform built nodes and remove nodes through onNode', () => {
      expect(
        parse('# Remove\n\nKeep', {
          onNode: (node) => {
            if (node.type === 'heading') {
              return null;
            }

            return node.type === 'text'
              ? { type: 'text', value: 'Changed' }
              : undefined;
          },
        }).json(),
      ).toMatchObject({
        children: [
          { type: 'paragraph', children: [{ type: 'text', value: 'Changed' }] },
        ],
      });
    });

    it('should validate closing assertions before hooks remove their owners', () => {
      expect(() =>
        parse(':: note#a\n  Body\n;; #b', { onNode: () => null }),
      ).toThrow();
    });

    it('should reject hooks that insert a flow node into phrasing children', () => {
      expect(() =>
        parse('Text', {
          onNode: (node) =>
            node.type === 'text'
              ? { type: 'paragraph', children: [] }
              : undefined,
        }),
      ).toThrow();
    });
  });

  describe('document metadata', () => {
    it.each(['---\nauthor: A', '---\na: 1\na: 2\n---', '---\n[1, 2]\n---'])(
      'should reject malformed committed front matter: %s',
      (source) => {
        expect(() => parse(source)).toThrow();
      },
    );

    it('should accept empty front matter without consuming the body', () => {
      expect(parse('---\n---\nBody').json()).toMatchObject({
        type: 'root',
        children: [{ type: 'paragraph', children: [{ value: 'Body' }] }],
      });
    });

    it.each(['page', 'database'])(
      'should represent application document classification %s',
      (type) => {
        expect(
          parse(
            `---\nkind: notion\ntype: ${type}\nref: doc\nauthor: Alvis\n---\n# Heading`,
          ).json(),
        ).toMatchObject({
          type,
          kind: 'notion',
          form: 'document',
          ref: 'doc',
          attributes: { author: 'Alvis' },
          children: [{ type: 'heading', depth: 1 }],
        });
      },
    );

    it('should let explicit front matter override document defaults per key', () => {
      expect(
        parse('---\nkind: notion\ntype: database\ntitle: Source\n---', {
          document: {
            kind: 'custom',
            type: 'page',
            ref: 'fallback',
            attributes: { title: 'Default', author: 'Alvis' },
          },
        }).json(),
      ).toMatchObject({
        type: 'database',
        kind: 'notion',
        form: 'document',
        ref: 'fallback',
        attributes: { title: 'Source', author: 'Alvis' },
      });
    });

    it('should reject a common document with an application classification', () => {
      expect(() => parse('---\nkind: common\ntype: page\n---')).toThrow();
    });
  });
});
