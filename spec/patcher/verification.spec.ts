import { describe, expect, it } from 'vitest';

import { toRoot } from '#mdcx';
import { parse, parseWithExtents } from '#parse';
import { patch } from '#patch';
import { PatchError } from '#patcher/errors';
import { planPatch } from '#patcher/plan';
import { verify } from '#patcher/verification';
import { select } from '#select';

import type { PatchEdit } from '#patcher/types';
import type { NodeMatch } from '#selector/types';

/**
 * selects the node at a structural path
 * @param source document source
 * @param path structural path of the node
 * @returns the match of the node
 */
function at(source: string, path: ReadonlyArray<string | number>): NodeMatch {
  const match = select(parse(source), {}).find(
    (candidate) => JSON.stringify(candidate.path) === JSON.stringify(path),
  );

  if (match === undefined) {
    throw new Error(`No node at ${JSON.stringify(path)}.`);
  }

  return match;
}

/**
 * reads the first node of a type in a source, without its reference
 * @param source document source
 * @param node selector of the node
 * @param index position of the node among the matches
 * @returns the node, ready to insert as content
 */
function take(source: string, node: `${string}:${string}`, index = 0): unknown {
  const match = select(parse(source), { node }).at(index);
  const { ref: _ref, ...shape } = match!.node;

  return shape;
}

/**
 * runs a patch expected to fail
 * @param source document source
 * @param edits edits of the batch
 * @returns the patch error
 */
function refusal(source: string, edits: PatchEdit[]): PatchError {
  try {
    patch(source, edits);
  } catch (exception) {
    if (exception instanceof PatchError) {
      return exception;
    }

    throw exception;
  }

  throw new Error('The patch succeeded.');
}

describe('fn:patch verification', () => {
  describe('insertions of the anchor type', () => {
    it.for([
      {
        name: 'a list item',
        source: '- a\n- b\n',
        path: ['children', 0, 'children', 1],
        content: take('- c\n', 'common:listItem'),
        expected: '- a\n- c\n- b\n',
      },
      {
        name: 'a paragraph',
        source: 'One.\n\nTwo.\n',
        path: ['children', 1],
        content: take('Three\n', 'common:paragraph'),
        expected: 'One.\n\nThree\n\nTwo.\n',
      },
      {
        name: 'a table row',
        source: '| h |\n| - |\n| a |\n',
        path: ['children', 0, 'children', 1],
        content: take('| h |\n| - |\n| z |\n', 'common:tableRow', 1),
        expected: '| h |\n| - |\n| z |\n| a |\n',
      },
      {
        name: 'an application block',
        source: ':: state:card #a\n  One.\n\n:: state:card #b\n  Two.\n',
        path: ['children', 1],
        content: take(':: state:card\n  Three\n', 'state:card'),
        expected:
          ':: state:card #a\n  One.\n\n:: state:card\n  Three\n\n:: state:card #b\n  Two.\n',
      },
      {
        name: 'a loose list item',
        source: '- a\n\n- b\n',
        path: ['children', 0, 'children', 0],
        content: take('- c\n', 'common:listItem'),
        expected: '- c\n\n- a\n\n- b\n',
      },
    ] as const)(
      'should insert $name before a sibling of its type',
      ({ source, path, content, expected }) => {
        const result = patch(source, [
          {
            action: 'insert',
            target: at(source, path),
            position: 'before',
            content: content as never,
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should edit the original node beside an inserted node of its type', () => {
      const source = ':: {a: 1}\nPara.\n';

      const result = patch(source, [
        {
          action: 'insert',
          target: at(source, []),
          position: 'first',
          content: take('New\n', 'common:paragraph') as never,
        },
        {
          action: 'setAttribute',
          target: at(source, ['children', 0]),
          key: 'a',
          value: 2,
        },
      ]);

      expect(result.source).toBe('New\n\n:: {a: 2}\nPara.\n');
    });
  });

  describe('structure changes', () => {
    it.for([
      {
        name: 'a text replacement that splits its paragraph',
        source: 'Para one two.\n',
        edit: {
          action: 'replaceText',
          target: at('Para one two.\n', ['children', 0]),
          search: 'one',
          replacement: 'one\n\n# Heading\n\nx',
        },
      },
      {
        name: 'a text replacement that adds a list item',
        source: '- a\n- b\n\nNext.\n',
        edit: {
          action: 'replaceText',
          target: at('- a\n- b\n\nNext.\n', ['children', 0, 'children', 0]),
          search: 'a',
          replacement: 'a\n- z',
        },
      },
      {
        name: 'inserted text that continues its anchor',
        source: '- a\n- b\n',
        edit: {
          action: 'insert',
          target: at('- a\n- b\n', ['children', 0, 'children', 1]),
          position: 'after',
          content: 'c',
        },
      },
      {
        name: 'a removal that joins its neighbours into a link',
        source: '[x]`c`(u)\n',
        edit: {
          action: 'remove',
          target: at('[x]`c`(u)\n', ['children', 0, 'children', 1]),
        },
      },
      {
        name: 'a cell that overflows its table columns',
        source: '| a |\n| - |\n| x |\n',
        edit: {
          action: 'insert',
          target: at('| a |\n| - |\n| x |\n', [
            'children',
            0,
            'children',
            1,
            'children',
            0,
          ]),
          position: 'after',
          content: 'y',
        },
      },
    ] as const)('should refuse $name', ({ source, edit }) => {
      expect(refusal(source, [edit as PatchEdit])).toMatchObject({
        code: 'invalid-result',
        edit: 0,
      });
    });

    it('should insert a list of another kind after a list as one sibling', () => {
      const source = '1. a\n2. b\n';

      const result = patch(source, [
        {
          action: 'insert',
          target: at(source, ['children', 0]),
          position: 'after',
          content: '- c',
        },
      ]);

      expect(result.source).toBe('1. a\n2. b\n\n- c\n');
      expect(select(result.document, { node: 'common:list' })).toHaveLength(2);
    });

    it('should refuse an item of another kind that starts a list of its own', () => {
      const source = '1. a\n2. b\n';

      expect(
        refusal(source, [
          {
            action: 'insert',
            target: at(source, ['children', 0, 'children', 1]),
            position: 'after',
            content: '- c',
          },
        ]),
      ).toMatchObject({ code: 'invalid-result', edit: 0 });
    });
  });
});

describe('fn:verify', () => {
  it('should refuse a document whose own attributes differ from the request', () => {
    const source = '---\na: 1\n---\nx\n';
    const { document, extents, definitions, readInline } = parseWithExtents(
      source,
      {},
    );
    const root = toRoot(document);
    const parsed = {
      text: source,
      root,
      newline: '\n',
      extents,
      definitions,
      readInline,
    };
    const plan = planPatch(parsed, [
      { action: 'setAttribute', target: at(source, []), key: 'a', value: 2 },
    ]);

    expect(() => verify(parsed, plan, { text: source, root })).toThrow(
      expect.objectContaining({ code: 'invalid-result', edit: 0 }),
    );
  });

  it.for([
    ['indents a new line', '```\na\n    b\n```\n'],
    ['loses a line', '```\na\n```\n'],
  ] as const)(
    'should refuse a code block whose text edit %s',
    ([, written]) => {
      const source = ':: { k: 1 }\n```\nx\n```\n';
      const { document, extents, definitions, readInline } = parseWithExtents(
        source,
        {},
      );
      const parsed = {
        text: source,
        root: toRoot(document),
        newline: '\n',
        extents,
        definitions,
        readInline,
      };
      const plan = planPatch(parsed, [
        {
          action: 'replaceText',
          target: at(source, ['children', 0]),
          search: 'x',
          replacement: 'a\nb',
        },
      ]);
      const text = `:: { k: 1 }\n${written}`;

      expect(() =>
        verify(parsed, plan, { text, root: toRoot(parse(text)) }),
      ).toThrow(expect.objectContaining({ code: 'invalid-result', edit: 0 }));
    },
  );

  it('should refuse a list that a removal inside it makes loose', () => {
    const source = '- a\n  :x[1]\n- c\n';
    const { document, extents, definitions, readInline } = parseWithExtents(
      source,
      {},
    );
    const parsed = {
      text: source,
      root: toRoot(document),
      newline: '\n',
      extents,
      definitions,
      readInline,
    };
    const plan = planPatch(parsed, [
      {
        action: 'remove',
        target: select(parse(source), { node: 'custom:x' })[0]!,
      },
    ]);
    const text = '- a\n\n- c\n';

    expect(() =>
      verify(parsed, plan, { text, root: toRoot(parse(text)) }),
    ).toThrow(expect.objectContaining({ code: 'invalid-result', edit: 0 }));
  });
});
