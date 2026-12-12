import { describe, expect, it } from 'vitest';

import { diff } from '#diff';
import { Mdcx } from '#mdcx';
import { parse } from '#parse';
import { ParseError } from '#parser/errors';
import { stringify } from '#stringify';

import type { MdcxRoot } from '#types';

const source = '# Title\n\n**Read** this.';

const tree: MdcxRoot = {
  type: 'root',
  children: [
    {
      type: 'paragraph',
      children: [{ type: 'text', value: 'Hello' }],
    },
  ],
};

describe('cl:Mdcx', () => {
  describe('constructor', () => {
    it('should detach the document from the caller tree', () => {
      const input = structuredClone(tree);
      const document = new Mdcx(input);
      input.children.length = 0;

      expect(document.json()).toEqual(tree);
    });

    it('should reject an invalid tree', () => {
      expect(
        () =>
          new Mdcx({ type: 'root', children: [{ type: 'bogus' }] } as never),
      ).toThrow(ParseError);
    });
  });

  describe('fn:fromJson', () => {
    it('should restore a document equal to the exported tree', () => {
      const document = parse(source);

      expect(Mdcx.fromJson(document.json()).json()).toEqual(document.json());
    });

    it('should restore a document from serialized JSON text', () => {
      const document = parse(source);
      const serialized = JSON.stringify(document);

      expect(Mdcx.fromJson(JSON.parse(serialized)).stringify()).toBe(
        document.stringify(),
      );
    });

    it('should reject a non-document value', () => {
      expect(() => Mdcx.fromJson({ type: 'paragraph', children: [] })).toThrow(
        ParseError,
      );
      expect(() => Mdcx.fromJson('# Title')).toThrow(ParseError);
    });
  });

  describe('fn:json', () => {
    it('should export a plain mutable copy of the tree', () => {
      const document = new Mdcx(tree);
      const json = document.json();

      expect(json).toEqual(tree);
      expect(json).not.toBe(document.json());
      expect(Object.getPrototypeOf(json)).toBe(Object.prototype);
      expect(Object.isFrozen(json)).toBe(false);
      expect(Object.isFrozen(json.children.at(0))).toBe(false);
    });

    it('should leave the document unchanged when the export is edited', () => {
      const document = new Mdcx(tree);
      const json = document.json();
      json.children.length = 0;

      expect(document.json()).toEqual(tree);
    });

    it('should not expose the tree through any public property', () => {
      const document = new Mdcx(tree);

      expect(Object.keys(document)).toEqual([]);
      expect('ast' in document).toBe(false);
      expect('toJson' in document).toBe(false);
    });
  });

  describe('fn:toJSON', () => {
    it('should be used by JSON.stringify', () => {
      const document = new Mdcx(tree);
      const serialized = JSON.stringify(document);

      expect(JSON.parse(serialized)).toEqual(tree);
      expect(document.toJSON()).toEqual(document.json());
    });
  });

  describe('fn:get', () => {
    const referenced = new Mdcx<'acme'>({
      type: 'root',
      ref: 'page',
      children: [
        {
          type: 'paragraph',
          ref: 'intro',
          children: [{ type: 'text', value: 'Hello', ref: 'greeting' }],
        },
        {
          type: 'card',
          kind: 'acme',
          form: 'block',
          ref: 'intro',
          attributes: { tone: 'info' },
          children: [],
        },
      ],
    });

    it('should return the root, a block, or an inline node by reference', () => {
      expect(referenced.get('page')).toMatchObject({ type: 'root' });
      expect(referenced.get('greeting')).toEqual({
        type: 'text',
        value: 'Hello',
        ref: 'greeting',
      });
    });

    it('should select the namespace when a kind is given', () => {
      expect(referenced.get('intro', 'common')).toMatchObject({
        type: 'paragraph',
      });
      expect(referenced.get('intro', 'acme')).toMatchObject({
        type: 'card',
        attributes: { tone: 'info' },
      });
      expect(referenced.get('greeting', 'acme')).toBeUndefined();
    });

    it('should throw when a reference is shared by several namespaces and no kind is given', () => {
      expect(() => referenced.get('intro')).toThrow(RangeError);
      expect(() => referenced.get('intro')).toThrow(/common, acme/);
    });

    it('should return undefined for an unknown reference', () => {
      expect(referenced.get('missing')).toBeUndefined();
      expect(referenced.get('missing', 'common')).toBeUndefined();
    });

    it('should return a frozen view that cannot change the document', () => {
      const node = referenced.get('greeting');

      expect(Object.isFrozen(node)).toBe(true);
      expect(() => {
        (node as { value: string }).value = 'Changed';
      }).toThrow(TypeError);
      expect(referenced.get('greeting')).toMatchObject({ value: 'Hello' });
    });

    it('should find references assigned by the parser', () => {
      const document = parse(':: note#a\n  Text');

      expect(document.get('a')).toMatchObject({ type: 'note', ref: 'a' });
    });
  });

  describe('fn:stringify', () => {
    it('should serialize like the stringify function', () => {
      const document = parse(source);

      expect(document.stringify()).toBe(stringify(document.json()));
      expect(document.stringify({ closingMarkers: 'none' })).toBe(
        stringify(document.json(), { closingMarkers: 'none' }),
      );
      expect(String(document)).toBe(document.stringify());
    });
  });

  describe('fn:select', () => {
    it('should select from its own tree', () => {
      expect(
        parse('Hi :x[there]{a: 1}#there.').select({ where: { a: 1 } }),
      ).toEqual([
        expect.objectContaining({
          path: ['children', 0, 'children', 1],
          node: expect.objectContaining({ ref: 'there' }),
        }),
      ]);
    });
  });

  describe('fn:diff', () => {
    it('should compare against wrapped and plain targets alike', () => {
      const before = parse('Hello');
      const after = parse('Hello world');

      expect(before.diff(after)).toEqual(diff(before.json(), after.json()));
      expect(before.diff(after.json())).toEqual(
        diff(before.json(), after.json()),
      );
    });
  });
});

describe('fn:stringify', () => {
  it('should accept a wrapped document', () => {
    expect(stringify(parse(source))).toBe(stringify(parse(source).json()));
  });
});

describe('fn:diff', () => {
  it('should accept wrapped documents and report frozen snapshots', () => {
    const before = parse('Hello');
    const after = parse('Hello world');
    const result = diff(before, after);

    expect(result).toEqual(diff(before.json(), after.json()));
    expect(result.sourceAst).toEqual(before.json());
    expect(result.targetAst).toEqual(after.json());
    expect(Object.isFrozen(result.sourceAst)).toBe(true);
  });
});
