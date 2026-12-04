import { describe, expect, it } from 'vitest';

import { diff, parse, stringify } from '#index';
import { normalize, validateTree } from '#tree';

import type { Attributes, MdcxRoot } from '#types';

describe('public semantic differ obligations', () => {
  it.each([
    { before: [[]], after: [{}] },
    { before: [[1]], after: [{ '0': 1 }] },
  ])(
    'should report nested array versus object changes $before [R27]',
    ({ before, after }) => {
      const source: MdcxRoot = {
        type: 'root',
        ref: 'doc',
        attributes: { nested: { value: before } },
        children: [],
      };
      const target: MdcxRoot = {
        ...source,
        attributes: { nested: { value: after } },
      };

      expect(diff(source, target).operations).toEqual([
        {
          type: 'update',
          identity: ['common', 'doc'],
          sourcePath: [],
          targetPath: [],
          old: source,
          new: target,
          from: { attributes: source.attributes },
          to: { attributes: target.attributes },
        },
      ]);
    },
  );

  it('should preserve and diff business range fields inside type-looking metadata [R28]', () => {
    const source: MdcxRoot = {
      type: 'root',
      attributes: {
        range: { min: 1, max: 3 },
        nested: { type: 'paragraph', range: { max: 3 } },
      },
      children: [],
    };
    const target: MdcxRoot = {
      ...source,
      attributes: {
        range: { min: 1, max: 4 },
        nested: { type: 'paragraph', range: { max: 4 } },
      },
    };

    expect(
      normalize(
        parse(
          stringify(target, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(target);
    expect(diff(source, target).operations).toEqual([
      {
        type: 'update',
        sourcePath: [],
        targetPath: [],
        old: source,
        new: target,
        from: { attributes: source.attributes },
        to: { attributes: target.attributes },
      },
    ]);
  });

  it('should preserve empty application data and detect each missing entry [R29]', () => {
    const attributes: Attributes = {
      range: 42,
      content: [],
      children: [],
      formats: [],
      annotations: {},
      nullable: null,
    };
    const tree: MdcxRoot = { type: 'root', attributes, children: [] };
    const reparsed = parse(
      stringify(tree, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      }),
    ).json();

    expect(normalize(reparsed)).toEqual(tree);

    for (const key of Object.keys(attributes)) {
      const damaged = {
        ...tree,
        attributes: Object.fromEntries(
          Object.entries(attributes).filter(([name]) => name !== key),
        ),
      };
      expect(normalize(damaged), key).not.toEqual(normalize(tree));
      expect(diff(tree, damaged).summary, key).toEqual({
        inserts: 0,
        deletes: 0,
        updates: 1,
        moves: 0,
      });
    }
  });

  it('should report same-identity application table to layout classification edits [R36]', () => {
    const source: MdcxRoot<'notion'> = {
      type: 'root',
      children: [
        {
          type: 'table',
          kind: 'notion',
          form: 'block',
          ref: 'entity',
          attributes: { header: false },
          children: [],
        },
      ],
    };
    const target: MdcxRoot<'notion'> = {
      type: 'root',
      children: [
        {
          type: 'layout',
          kind: 'notion',
          form: 'block',
          ref: 'entity',
          attributes: { header: false },
          children: [],
        },
      ],
    };

    expect(
      normalize(
        parse(
          stringify(source, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(normalize(source));
    expect(
      normalize(
        parse(
          stringify(target, {
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          }),
        ).json(),
      ),
    ).toEqual(normalize(target));
    expect(diff(source, target).operations).toEqual([
      {
        type: 'update',
        identity: ['notion', 'entity'],
        sourcePath: ['children', 0],
        targetPath: ['children', 0],
        old: source.children.at(0),
        new: target.children.at(0),
        from: { type: 'table' },
        to: { type: 'layout' },
      },
    ]);
  });

  it('should keep nested caller attributes unchanged across repeated diffs [R39]', () => {
    const source: MdcxRoot = {
      type: 'root',
      attributes: { values: [{ nested: [1, null, 'before'] }] },
      children: [],
    };
    const target: MdcxRoot = {
      type: 'root',
      attributes: { values: [{ nested: [1, null, 'after'] }] },
      children: [],
    };
    const before = structuredClone({ source, target });
    const first = diff(source, target);
    const second = diff(source, target);

    expect({ source, target }).toEqual(before);
    expect(second.operations).toEqual(first.operations);
    expect(first.summary).toEqual({
      inserts: 0,
      deletes: 0,
      updates: 1,
      moves: 0,
    });
  });

  it('should reject noncloneable semantic attributes before diffing [R39]', () => {
    const source = {
      type: 'root',
      attributes: { callback: () => 'value' },
      children: [],
    };

    expect(() => {
      validateTree(source);
      diff(source, { type: 'root', children: [] });
    }).toThrow();
  });
});
