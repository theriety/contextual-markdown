import { describe, expect, expectTypeOf, it } from 'vitest';

import { Mdcx } from '#mdcx';
import { parse } from '#parse';
import { ValidationError } from '#validator/errors';

import {
  later,
  number,
  object,
  optional,
  string,
  upper,
} from './validator/fixtures';

import type { MdcxRoot } from '#types';
import type {
  MdcxSchema,
  StandardSchemaV1,
  ValidationIssue,
} from '#validator/types';

const page = new Mdcx<'acme'>({
  type: 'page',
  kind: 'acme',
  form: 'document',
  ref: 'home',
  attributes: { title: 'Home' },
  children: [
    {
      type: 'heading',
      depth: 1,
      children: [{ type: 'text', value: 'Welcome' }],
    },
    {
      type: 'card',
      kind: 'acme',
      form: 'block',
      ref: 'first',
      attributes: { tone: 'info' },
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: 'One' }] },
      ],
    },
    {
      type: 'card',
      kind: 'acme',
      form: 'block',
      attributes: { tone: 7 },
      children: [],
    },
  ],
});

/**
 * runs a validation expected to fail and returns its error
 * @param document document to validate
 * @param schema schema to validate against
 * @returns the thrown validation error
 */
function failure(document: Mdcx<string>, schema: MdcxSchema): ValidationError {
  try {
    document.validate(schema);
  } catch (error) {
    if (error instanceof ValidationError) {
      return error;
    }

    throw error;
  }

  throw new Error('Expected validation to fail.');
}

/**
 * lists the messages of a failed validation
 * @param document document to validate
 * @param schema schema to validate against
 * @returns issue messages in document order
 */
function messages(document: Mdcx<string>, schema: MdcxSchema): string[] {
  return failure(document, schema).issues.map((issue) => issue.message);
}

describe('fn:validate', () => {
  describe('success', () => {
    it('should return the same document when it conforms', () => {
      expect(page.validate({ root: 'acme:page' })).toBe(page);
    });

    it('should accept an empty schema', () => {
      expect(page.validate({})).toBe(page);
    });

    it('should leave the tree unchanged even when a validator transforms its value', () => {
      const before = page.json();
      page.validate({
        nodes: { 'acme:page': { attributes: { title: upper } } },
      });

      expect(page.json()).toEqual(before);
    });
  });

  describe('root', () => {
    it('should report a root that matches none of the root selectors', () => {
      const error = failure(page, { root: ['common:root', 'acme:site'] });

      expect(error.code).toBe('MDCX_SCHEMA_VIOLATION');
      expect(error.issues).toEqual<ValidationIssue[]>([
        {
          message: 'The document root must match common:root or acme:site.',
          path: [],
          selector: 'acme:page',
          ref: 'home',
        },
      ]);
    });

    it('should accept wildcard root selectors', () => {
      expect(page.validate({ root: 'acme:*' })).toBe(page);
      expect(page.validate({ root: '*:page' })).toBe(page);
      expect(parse('Text').validate({ root: 'common:root' })).toBeInstanceOf(
        Mdcx,
      );
    });
  });

  describe('ref', () => {
    it('should require a reference when the rule is true', () => {
      expect(messages(page, { nodes: { 'acme:card': { ref: true } } })).toEqual(
        ['A reference is required.'],
      );
    });

    it('should forbid a reference when the rule is false', () => {
      const error = failure(page, { nodes: { 'acme:card': { ref: false } } });

      expect(error.issues).toMatchObject([
        {
          message: 'A reference is not allowed.',
          ref: 'first',
          path: ['children', 1],
        },
      ]);
    });

    it('should require a matching reference when the rule is a pattern', () => {
      expect(
        messages(page, { nodes: { 'acme:page': { ref: /^page-/u } } }),
      ).toEqual(['Reference "home" does not match /^page-/u.']);
      expect(page.validate({ nodes: { 'acme:page': { ref: /^h/u } } })).toBe(
        page,
      );
    });

    it('should give the same answer for a global pattern on every node', () => {
      const pattern = /^[a-z]+$/gu;
      const document = new Mdcx({
        type: 'root',
        children: [
          { type: 'paragraph', ref: 'a', children: [] },
          { type: 'paragraph', ref: 'b', children: [] },
        ],
      });

      expect(
        document.validate({ nodes: { 'common:paragraph': { ref: pattern } } }),
      ).toBe(document);
      expect(
        document.validate({ nodes: { 'common:paragraph': { ref: pattern } } }),
      ).toBe(document);
    });
  });

  describe('attributes', () => {
    it('should check each attribute with its validator', () => {
      const error = failure(page, {
        nodes: { 'acme:card': { attributes: { tone: string } } },
      });

      expect(error.issues).toMatchObject([
        {
          message: 'Attribute tone: Expected a string',
          path: ['children', 2],
          selector: 'acme:card',
          attribute: ['tone'],
        },
      ]);
    });

    it('should pass undefined for a missing attribute', () => {
      expect(
        messages(page, {
          nodes: { 'acme:card': { attributes: { size: number } } },
        }),
      ).toEqual([
        'Attribute size: Expected a number',
        'Attribute size: Expected a number',
      ]);
      expect(
        page.validate({
          nodes: { 'acme:card': { attributes: { size: optional(number) } } },
        }),
      ).toBe(page);
    });

    it('should allow other attributes unless additionalAttributes is false', () => {
      const schema = {
        nodes: { 'acme:page': { attributes: { owner: optional(string) } } },
      } satisfies MdcxSchema;

      expect(page.validate(schema)).toBe(page);
      expect(
        messages(page, {
          nodes: {
            'acme:page': {
              attributes: { owner: optional(string) },
              additionalAttributes: false,
            },
          },
        }),
      ).toEqual(['Attribute title: Attribute "title" is not allowed.']);
    });

    it('should accept declared attributes when additional attributes are forbidden', () => {
      expect(
        page.validate({
          nodes: {
            'acme:page': {
              attributes: { title: string },
              additionalAttributes: false,
            },
          },
        }),
      ).toBe(page);
    });

    it('should accept a node without attributes when additional attributes are forbidden', () => {
      const document = parse('Text');

      expect(
        document.validate({
          nodes: {
            'common:paragraph': {
              attributes: { note: optional(string) },
              additionalAttributes: false,
            },
          },
        }),
      ).toBe(document);
    });

    it('should give a whole-object validator an empty object when attributes are absent', () => {
      const document = parse('Text');

      expect(
        document.validate({
          nodes: {
            'common:paragraph': {
              attributes: object({ note: optional(string) }),
            },
          },
        }),
      ).toBe(document);
      expect(
        messages(document, {
          nodes: {
            'common:paragraph': { attributes: object({ note: string }) },
          },
        }),
      ).toEqual(['Attribute note: Expected a string']);
    });

    it('should append the validator issue path to the attribute path', () => {
      const error = failure(page, {
        nodes: { 'acme:card': { attributes: object({ tone: string }) } },
      });

      expect(error.issues[0]?.attribute).toEqual(['tone']);
    });

    it('should accept plain property keys in a validator issue path', () => {
      const nested = {
        '~standard': {
          version: 1,
          vendor: 'spec',
          validate: () => ({ issues: [{ message: 'Bad', path: ['a', 0] }] }),
        },
      } as const;

      expect(
        failure(page, {
          nodes: { 'acme:page': { attributes: { title: nested } } },
        }).issues[0]?.attribute,
      ).toEqual(['title', 'a', 0]);
    });
  });

  describe('children', () => {
    it('should accept children that follow the content model', () => {
      expect(
        page.validate({
          nodes: {
            'acme:page': {
              children: ['common:heading', { node: 'acme:card', min: 1 }],
            },
            'acme:card': { children: [{ node: 'common:paragraph', max: 3 }] },
          },
        }),
      ).toBe(page);
    });

    it('should report the first child the content model cannot accept', () => {
      expect(
        messages(page, {
          nodes: { 'acme:page': { children: ['common:heading', 'acme:card'] } },
        }),
      ).toEqual([
        'Children do not match [common:heading, acme:card]: unexpected acme:card at position 2.',
      ]);
    });

    it('should report children that end before the content model is satisfied', () => {
      expect(
        messages(page, {
          nodes: { 'acme:card': { children: ['common:paragraph'] } },
        }),
      ).toEqual([
        'Children do not match [common:paragraph]: children end too early at position 0.',
      ]);
    });

    it('should accept any of several selectors in one step', () => {
      expect(
        page.validate({
          nodes: {
            'acme:page': {
              children: [
                { node: ['common:heading', 'acme:card'], min: 3, max: 3 },
              ],
            },
          },
        }),
      ).toBe(page);
    });

    it('should not depend on greedy repetition', () => {
      const document = parse('One\n\nTwo');

      expect(
        document.validate({
          nodes: {
            'common:root': {
              children: [
                { node: 'common:paragraph', max: 2 },
                'common:paragraph',
              ],
            },
          },
        }),
      ).toBe(document);
    });

    it('should report any child when the content model is empty', () => {
      expect(
        messages(page, { nodes: { 'acme:card': { children: [] } } }),
      ).toEqual([
        'Children do not match [no children]: unexpected common:paragraph at position 0.',
      ]);
    });

    it('should describe bounded choices in the expected content model', () => {
      expect(
        messages(page, {
          nodes: {
            'acme:page': {
              children: [{ node: ['common:heading', 'acme:card'], max: 2 }],
            },
          },
        }),
      ).toEqual([
        'Children do not match [(common:heading | acme:card){0,2}]: unexpected acme:card at position 2.',
      ]);
    });

    it('should fail once when several repetitions reach the same dead end', () => {
      expect(
        messages(page, {
          nodes: {
            'acme:page': {
              children: [{ node: '*:*' }, { node: '*:*' }, 'acme:missing'],
            },
          },
        }),
      ).toEqual([
        'Children do not match [*:*{0,}, *:*{0,}, acme:missing]: children end too early at position 3.',
      ]);
    });

    it('should treat a node without children as having none', () => {
      expect(
        messages(page, { nodes: { 'common:text': { children: ['*:*'] } } }),
      ).toEqual([
        'Children do not match [*:*]: children end too early at position 0.',
        'Children do not match [*:*]: children end too early at position 0.',
      ]);
    });
  });

  describe('rule selection', () => {
    it('should apply only the most specific matching rule', () => {
      const schema = {
        nodes: {
          '*:*': { ref: true },
          '*:card': { ref: false },
          'acme:*': { ref: true },
          'acme:card': { attributes: { tone: optional(string) } },
        },
      } satisfies MdcxSchema;

      // heading and text use *:*, the page uses acme:*, and cards use acme:card
      expect(messages(page, schema)).toEqual([
        'A reference is required.',
        'A reference is required.',
        'A reference is required.',
        'A reference is required.',
        'Attribute tone: Expected a string',
      ]);
    });

    it('should report nodes no rule matches when unknown is reject', () => {
      const error = failure(page, {
        unknown: 'reject',
        nodes: { 'acme:*': {}, 'common:paragraph': {}, 'common:text': {} },
      });

      expect(error.issues).toMatchObject([
        { selector: 'common:heading', path: ['children', 0] },
      ]);
      expect(
        page.validate({
          unknown: 'reject',
          nodes: { 'acme:*': {}, 'common:*': {} },
        }),
      ).toBe(page);
    });
  });

  describe('issues', () => {
    it('should collect every violation in document order', () => {
      const error = failure(page, {
        root: 'common:root',
        nodes: { 'acme:card': { ref: true, attributes: { tone: string } } },
      });

      expect(error.issues.map((issue) => issue.path)).toEqual([
        [],
        ['children', 2],
        ['children', 2],
      ]);
      expect(error.message).toBe(
        'The document does not match the schema: The document root must match common:root. (and 2 more)',
      );
    });

    it('should locate an issue in the original source', () => {
      const error = failure(parse(':: acme:card {tone: 1}\n  Text'), {
        nodes: { 'acme:card': { attributes: { tone: string } } },
      });

      expect(error.issues[0]).toMatchObject({
        selector: 'acme:card',
        range: { start: { line: 1, column: 1 } },
      });
    });
  });

  describe('malformed schema', () => {
    it.each<[string, unknown]>([
      ['a selector without a colon', { root: 'page' }],
      ['a selector with spaces', { nodes: { 'acme: card': {} } }],
      [
        'a bad children selector',
        { nodes: { 'acme:card': { children: ['card'] } } },
      ],
      [
        'min above max',
        {
          nodes: {
            'acme:card': { children: [{ node: '*:*', min: 2, max: 1 }] },
          },
        },
      ],
      [
        'a fractional bound',
        { nodes: { 'acme:card': { children: [{ node: '*:*', max: 1.5 }] } } },
      ],
      [
        'an empty selector list',
        { nodes: { 'acme:card': { children: [{ node: [] }] } } },
      ],
      [
        'a non-validator attribute rule',
        { nodes: { 'acme:card': { attributes: { tone: 'string' } } } },
      ],
      ['a string ref rule', { nodes: { 'acme:card': { ref: 'yes' } } }],
      ['an unknown policy', { unknown: 'deny' }],
      ['a non-object rule', { nodes: { 'acme:card': null } }],
      ['a non-object schema', null],
    ])('should reject %s', (_, schema) => {
      const error = failure(page, schema as MdcxSchema);

      expect(error.code).toBe('MDCX_SCHEMA_INVALID');
      expect(error.issues).toEqual([]);
    });

    it('should reject an asynchronous validator', () => {
      expect(
        failure(page, {
          nodes: { 'acme:page': { attributes: { title: later } } },
        }).code,
      ).toBe('MDCX_SCHEMA_INVALID');
    });

    it('should reject an asynchronous validator without leaking its rejection', async () => {
      const rejected: unknown[] = [];
      const onRejection = (reason: unknown): void => {
        rejected.push(reason);
      };
      const failing: StandardSchemaV1<string> = {
        '~standard': {
          version: 1,
          vendor: 'spec',
          validate: async () => {
            throw new Error('unavailable');
          },
        },
      };

      // validation settles synchronously, so a rejection it fails to handle
      // only surfaces as a process event after the next macrotask
      process.on('unhandledRejection', onRejection);
      try {
        expect(
          failure(page, {
            nodes: { 'acme:page': { attributes: { title: failing } } },
          }).code,
        ).toBe('MDCX_SCHEMA_INVALID');
        await new Promise((resolve) => setTimeout(resolve, 0));
      } finally {
        process.off('unhandledRejection', onRejection);
      }

      expect(rejected).toEqual([]);
    });

    it('should not run an asynchronous validator whose rule matches no node', () => {
      expect(
        page.validate({
          nodes: { 'acme:banner': { attributes: { title: later } } },
        }),
      ).toBe(page);
    });
  });

  describe('types', () => {
    it('should narrow the root by its declared selector and rule', () => {
      const validated = parse(
        '---\nkind: acme\ntype: page\nref: home\ntitle: Home\n---\nText',
      ).validate({
        root: 'acme:page',
        nodes: {
          'acme:page': {
            ref: true,
            attributes: { title: string, owner: optional(string) },
            children: [{ node: ['common:paragraph', 'acme:card'] }],
          },
          'acme:card': { attributes: object({ tone: string }) },
        },
      });
      const root = validated.json();

      expectTypeOf(root.type).toEqualTypeOf<'page'>();
      expectTypeOf(root.ref).toEqualTypeOf<string>();
      expectTypeOf(root.attributes.title).toEqualTypeOf<string>();
      expectTypeOf(root.attributes.owner).toEqualTypeOf<string | undefined>();
      expectTypeOf(root.children.at(0)!.type).toEqualTypeOf<
        'paragraph' | 'card'
      >();
      expect(root.attributes.title).toBe('Home');
    });

    it('should type child attributes through nested rules', () => {
      const deck = new Mdcx<'acme'>({
        type: 'deck',
        kind: 'acme',
        form: 'document',
        children: [
          { type: 'card', kind: 'acme', form: 'block', children: [] },
          {
            type: 'card',
            kind: 'acme',
            form: 'block',
            attributes: { tone: 'info' },
            children: [],
          },
        ],
      });
      const [, card] = deck
        .validate({
          root: 'acme:deck',
          nodes: {
            'acme:deck': { children: [{ node: 'acme:card' }] },
            'acme:card': { attributes: { tone: optional(string) } },
          },
        })
        .json().children;

      expectTypeOf(card!.type).toEqualTypeOf<'card'>();
      expectTypeOf(card!.kind).toEqualTypeOf<'acme'>();
      expectTypeOf(card!.attributes).toEqualTypeOf<
        { tone?: string } | undefined
      >();
      expect(card?.attributes?.tone).toBe('info');
    });

    it('should not narrow rule fields through a wildcard selector', () => {
      const deck = new Mdcx<'acme'>({
        type: 'deck',
        kind: 'acme',
        form: 'document',
        children: [{ type: 'card', kind: 'acme', form: 'block', children: [] }],
      });
      const [card] = deck
        .validate({
          root: 'acme:deck',
          nodes: {
            'acme:deck': { children: [{ node: 'acme:*' }] },
            'acme:*': { ref: true },
            'acme:card': {},
          },
        })
        .json().children;

      expectTypeOf(card!.kind).toEqualTypeOf<'acme'>();
      expectTypeOf(card!.ref).toEqualTypeOf<string | undefined>();
      expect(card?.ref).toBeUndefined();
    });

    it('should leave the root type unchanged without a root selector', () => {
      const validated = page.validate({
        nodes: { 'acme:page': { ref: true } },
      });

      expectTypeOf(validated.json()).toEqualTypeOf<MdcxRoot<'acme'>>();
    });

    it('should keep a validated document usable wherever a document is expected', () => {
      const validated = page.validate({ root: 'acme:page' });

      expectTypeOf(validated).toMatchTypeOf<Mdcx<'acme'>>();
      expect(validated.stringify()).toBe(page.stringify());
    });
  });
});
