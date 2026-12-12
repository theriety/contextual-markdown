import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { hash } from '#hash';
import { Mdcx } from '#mdcx';
import { parse } from '#parse';
import { ParseError } from '#parser/errors';
import { patch } from '#patch';
import { PatchError } from '#patcher/errors';
import { select } from '#select';

import { ValidationError } from '#validator/errors';

import type { NodeQuery } from '#selector/types';

/**
 * reads a copied state example
 * @param name fixture file name
 * @returns fixture source
 */
function readFixture(name: string): string {
  return readFileSync(new URL(`patcher/fixtures/${name}`, import.meta.url), {
    encoding: 'utf8',
  });
}

const stream = readFixture('stream.mdcx');
const journal = readFixture('journal.mdcx');
const plan = readFixture('plan.mdcx');
const overview = readFixture('overview.mdcx');
const board = readFixture('board.mdcx');

/**
 * writes the source expected when only one extent changes, so comparing it
 * with a patched source proves every other byte is unchanged
 * @param source original source
 * @param change the one changed extent
 * @param change.start offset of the changed extent
 * @param change.removed bytes the extent holds in the original
 * @param change.inserted bytes the extent holds afterwards
 * @returns the expected source
 */
function splice(
  source: string,
  change: { start: number; removed: string; inserted: string },
): string {
  const { start, removed, inserted } = change;

  if (start < 0 || source.slice(start, start + removed.length) !== removed) {
    throw new Error(
      `The fixture does not hold ${JSON.stringify(removed)} at ${start}.`,
    );
  }

  return `${source.slice(0, start)}${inserted}${source.slice(start + removed.length)}`;
}

/**
 * runs a patch that must be refused
 * @param run callback that patches a source
 * @returns the PatchError it throws
 */
function refusal(run: () => unknown): PatchError {
  try {
    run();
  } catch (error) {
    if (error instanceof PatchError) {
      return error;
    }

    throw error;
  }

  throw new Error('The patch was not refused.');
}

describe('fn:patch', () => {
  describe('block attributes', () => {
    it('should rewrite only the value of an existing attribute', () => {
      const result = patch(stream, [
        {
          action: 'setAttribute',
          target: { ref: 'task-LFE' },
          key: 'status',
          value: 'blocked',
        },
      ]);

      expect(result.source).toBe(
        splice(stream, {
          start: stream.indexOf('done, summary: Define'),
          removed: 'done',
          inserted: 'blocked',
        }),
      );
    });

    it('should append a new attribute inside the existing mapping', () => {
      const result = patch(journal, [
        {
          action: 'setAttribute',
          target: { ref: 'event-7-1' },
          key: 'note',
          value: 'late: yes',
        },
      ]);

      expect(result.source).toBe(
        splice(journal, {
          start: journal.indexOf('} #event-7-1'),
          removed: '',
          inserted: ', note: "late: yes"',
        }),
      );
    });

    it('should insert a mapping into a header that has none', () => {
      const result = patch(plan, [
        {
          action: 'setAttribute',
          target: { ref: 'preamble-remainder' },
          key: 'status',
          value: 'open',
        },
      ]);

      expect(result.source).toBe(
        splice(plan, {
          start: plan.indexOf(' #preamble-remainder'),
          removed: '',
          inserted: ' { status: open }',
        }),
      );
    });

    it('should remove one entry and its comma from the middle of a mapping', () => {
      const result = patch(stream, [
        {
          action: 'deleteAttribute',
          target: { ref: 'task-LFE' },
          key: 'summary',
        },
      ]);

      expect(result.source).toBe(
        splice(stream, {
          start: stream.indexOf('summary: Define the contract'),
          removed: 'summary: Define the contract, ',
          inserted: '',
        }),
      );
    });

    it('should remove the last entry with the comma before it', () => {
      const result = patch(stream, [
        {
          action: 'deleteAttribute',
          target: { ref: 'note-zod-only' },
          key: 'by',
        },
      ]);

      expect(result.source).toBe(
        splice(stream, {
          start: stream.indexOf(', by: user'),
          removed: ', by: user',
          inserted: '',
        }),
      );
    });

    it('should drop an emptied mapping with its separating space when the header keeps a selector', () => {
      const result = patch(board, [
        {
          action: 'deleteAttribute',
          target: { ref: 'lane-doing' },
          key: 'title',
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf(' {title: Doing}'),
          removed: ' {title: Doing}',
          inserted: '',
        }),
      );
    });

    it('should keep an empty mapping where a bare header would vanish', () => {
      const source = 'Intro.\n\n:: {a: 1}\nBody.\n';

      const result = patch(source, [
        {
          action: 'deleteAttribute',
          target: { node: 'common:paragraph', where: { a: 1 } },
          key: 'a',
        },
      ]);

      expect(result.source).toBe('Intro.\n\n:: {}\nBody.\n');
    });

    it('should leave the source unchanged when deleting an absent attribute', () => {
      const result = patch(stream, [
        {
          action: 'deleteAttribute',
          target: { ref: 'task-LFE' },
          key: 'absent',
        },
      ]);

      expect(result.source).toBe(stream);
    });

    it('should apply several attribute edits of one node as one in-place mapping change', () => {
      const result = patch(stream, [
        {
          action: 'setAttribute',
          target: { ref: 'task-LFE' },
          key: 'status',
          value: 'blocked',
        },
        {
          action: 'setAttribute',
          target: { ref: 'task-LFE' },
          key: 'reason',
          value: 'waiting',
        },
      ]);

      expect(result.source).toBe(
        splice(stream, {
          start: stream.indexOf('done, summary: Define'),
          removed: stream.slice(
            stream.indexOf('done, summary: Define'),
            stream.indexOf('} #task-LFE'),
          ),
          inserted: stream
            .slice(
              stream.indexOf('done, summary: Define'),
              stream.indexOf('} #task-LFE'),
            )
            .replace('done', 'blocked')
            .concat(', reason: waiting'),
        }),
      );
    });

    it('should write a header line above an unannotated paragraph', () => {
      const result = patch(board, [
        {
          action: 'setAttribute',
          target: select(parse(board), { node: 'common:paragraph' }).at(-1)!,
          key: 'tone',
          value: 'calm',
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('Closing words.'),
          removed: '',
          inserted: ':: { tone: calm }\n',
        }),
      );
    });

    it('should annotate a table row on its own line', () => {
      const result = patch(board, [
        {
          action: 'setAttribute',
          target: { node: 'common:tableRow', row: 'Tests' },
          key: 'flaky',
          value: true,
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('| Tests'),
          removed: '',
          inserted: ':: { flaky: true } ',
        }),
      );
    });

    it('should refuse attributes for a block whose annotation would capture another node', () => {
      expect(
        refusal(() =>
          patch(board, [
            {
              action: 'setAttribute',
              target: { node: 'common:list' },
              key: 'a',
              value: 1,
            },
          ]),
        ),
      ).toMatchObject({ code: 'unsupported' });
    });
  });

  describe('inline attributes', () => {
    it('should rewrite only the value inside an inline mapping in a table cell', () => {
      const result = patch(board, [
        {
          action: 'setAttribute',
          target: { ref: 'status-lint' },
          key: 'run',
          value: 42,
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('41}'),
          removed: '41',
          inserted: '42',
        }),
      );
    });

    it('should insert a mapping between the content bracket and the reference', () => {
      const source = 'See :x[it]#ref-1 now.\n';

      const result = patch(source, [
        {
          action: 'setAttribute',
          target: { ref: 'ref-1' },
          key: 'a',
          value: [1, 2],
        },
      ]);

      expect(result.source).toBe(
        splice(source, {
          start: source.indexOf('#ref-1'),
          removed: '',
          inserted: '{ a: [ 1, 2 ] }',
        }),
      );
    });

    it('should drop an emptied mapping from a named inline annotation', () => {
      const result = patch(board, [
        { action: 'deleteAttribute', target: { ref: 'link-a' }, key: 'target' },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('{target: "contract'),
          removed: '{target: "contract.mdcx#sc-1"}',
          inserted: '',
        }),
      );
    });

    it('should keep an empty mapping on an anonymous annotation', () => {
      const result = patch(board, [
        {
          action: 'deleteAttribute',
          target: { node: 'common:text', where: { seen: true } },
          key: 'seen',
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('seen: true'),
          removed: 'seen: true',
          inserted: '',
        }),
      );
    });

    it('should wrap an unannotated inline node in an anonymous annotation', () => {
      const source = 'Read **this** now.\n';

      const result = patch(source, [
        {
          action: 'setAttribute',
          target: { node: 'common:strong' },
          key: 'a',
          value: 1,
        },
      ]);

      expect(result.source).toBe('Read :[**this**]{ a: 1 } now.\n');
    });
  });

  describe('front matter', () => {
    it('should rewrite one value and keep its comment', () => {
      const source = '---\nkind: state\nphase: working # draft\n---\n# T\n';

      const result = patch(source, [
        {
          action: 'setAttribute',
          target: { node: 'state:*' },
          key: 'phase',
          value: 'done',
        },
      ]);

      expect(result.source).toBe(
        splice(source, {
          start: source.indexOf('working'),
          removed: 'working',
          inserted: 'done',
        }),
      );
    });

    it('should append a new entry before the closing fence', () => {
      const result = patch(board, [
        {
          action: 'setAttribute',
          target: { node: 'state:board' },
          key: 'sprint',
          value: 4,
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('---\n# Board'),
          removed: '',
          inserted: 'sprint: 4\n',
        }),
      );
    });

    it('should replace a block sequence value with its flow form', () => {
      const result = patch(board, [
        {
          action: 'setAttribute',
          target: { node: 'state:board' },
          key: 'tags',
          value: ['billing'],
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('tags:'),
          removed: 'tags:\n  - billing\n  - state',
          inserted: 'tags: [ billing ]',
        }),
      );
    });

    it('should remove a whole entry line', () => {
      const result = patch(board, [
        {
          action: 'deleteAttribute',
          target: { node: 'state:board' },
          key: 'owner',
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('owner:'),
          removed: 'owner: tech-lead\n',
          inserted: '',
        }),
      );
    });

    it('should fill an empty value written as a bare key', () => {
      const source = '---\nkind: state\nnote:\n---\nBody.\n';

      const result = patch(source, [
        {
          action: 'setAttribute',
          target: { node: 'state:*' },
          key: 'note',
          value: 'x',
        },
      ]);

      expect(result.source).toBe('---\nkind: state\nnote: x\n---\nBody.\n');
    });

    it('should edit a flow mapping front matter in place', () => {
      const source = '---\n{ kind: state, type: page, a: 1 }\n---\nBody.\n';

      const result = patch(source, [
        {
          action: 'setAttribute',
          target: { node: 'state:page' },
          key: 'b',
          value: 2,
        },
        { action: 'deleteAttribute', target: { node: 'state:page' }, key: 'a' },
      ]);

      expect(result.source).toBe(
        '---\n{ kind: state, type: page, b: 2 }\n---\nBody.\n',
      );
    });

    it('should fill an empty front matter', () => {
      const result = patch('---\n---\nBody.\n', [
        {
          action: 'setAttribute',
          target: { node: 'common:root' },
          key: 'a',
          value: 1,
        },
      ]);

      expect(result.source).toBe('---\na: 1\n---\nBody.\n');
    });

    it('should add front matter to a document without one', () => {
      const result = patch('Body.\n', [
        {
          action: 'setAttribute',
          target: { node: 'common:root' },
          key: 'a',
          value: 1,
        },
      ]);

      expect(result.source).toBe('---\na: 1\n---\nBody.\n');
    });

    it('should add nothing when deleting from a document without front matter', () => {
      const result = patch('Body.\n', [
        {
          action: 'deleteAttribute',
          target: { node: 'common:root' },
          key: 'a',
        },
      ]);

      expect(result.source).toBe('Body.\n');
    });

    it('should refuse a structural selector as an attribute key', () => {
      expect(() =>
        patch(board, [
          {
            action: 'setAttribute',
            target: { node: 'state:board' },
            key: 'type',
            value: 'x',
          },
        ]),
      ).toThrow(
        new TypeError(
          '"type" is a structural selector, not an attribute; it cannot be edited as one.',
        ),
      );
    });
  });

  describe('node edits', () => {
    it('should replace a nested block with source text', () => {
      const result = patch(board, [
        {
          action: 'replace',
          target: { ref: 'card-b' },
          content: ':: state:card {status: done} #card-b\n  Reviewed.',
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf(':: state:card #card-b'),
          removed:
            ':: state:card #card-b\n    Review **fixtures** and :[notes]{seen: true}.',
          inserted: ':: state:card {status: done} #card-b\n    Reviewed.',
        }),
      );
    });

    it('should replace a sibling run with nodes written by the library', () => {
      const source = '# T\n\nOne.\n\nTwo.\n\nThree.\n';
      const replacement = select(parse('Fresh.\n\nAgain.'), {
        node: 'common:paragraph',
      }).map(({ node }) => node);

      const result = patch(source, [
        {
          action: 'replace',
          target: { node: 'common:paragraph' },
          content: replacement,
        },
      ]);

      expect(result.source).toBe('# T\n\nFresh\\.\n\nAgain\\.\n');
    });

    it('should remove a block with the blank lines that follow it', () => {
      const result = patch(stream, [
        { action: 'remove', target: { ref: 'task-JSN' } },
      ]);

      expect(result.source).toBe(
        splice(stream, {
          start: stream.indexOf(':: state:task {status: superseded'),
          removed: stream.slice(
            stream.indexOf(':: state:task {status: superseded'),
            stream.indexOf(':: state:note'),
          ),
          inserted: '',
        }),
      );
    });

    it('should remove a final block with the blank lines before it', () => {
      const result = patch(journal, [
        { action: 'remove', target: { ref: 'event-7-2' } },
      ]);

      expect(result.source).toBe(
        splice(journal, {
          start: journal.indexOf('\n:: state:event {at: 2026-12-06'),
          removed: journal.slice(
            journal.indexOf('\n:: state:event {at: 2026-12-06'),
          ),
          inserted: '',
        }),
      );
    });

    it('should remove a list item with its line break only', () => {
      const result = patch(board, [
        {
          action: 'remove',
          target: select(parse(board), { node: 'common:listItem' })[0]!,
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('- First step'),
          removed: '- First step\n',
          inserted: '',
        }),
      );
    });

    it('should remove an inline node with one of the two spaces around it', () => {
      const result = patch(board, [
        { action: 'remove', target: { node: 'common:strong' } },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('**fixtures**'),
          removed: '**fixtures** ',
          inserted: '',
        }),
      );
    });

    it('should remove only the extent of a block that shares its line', () => {
      const source = '- Item\n';

      const result = patch(source, [
        {
          action: 'remove',
          target: {
            node: 'common:paragraph',
            within: { node: 'common:listItem' },
          },
        },
      ]);

      expect(result.source).toBe('- \n');
    });

    it('should insert a sibling block after a nested block with its indentation', () => {
      const result = patch(board, [
        {
          action: 'insert',
          target: { ref: 'card-a' },
          position: 'after',
          content: ':: state:card #card-c\n  Plan the rollout.',
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('\n\n  :: state:card #card-b'),
          removed: '',
          inserted: '\n\n  :: state:card #card-c\n    Plan the rollout.',
        }),
      );
    });

    it('should insert a list item before another', () => {
      const result = patch(board, [
        {
          action: 'insert',
          target: select(parse(board), { node: 'common:listItem' })[1]!,
          position: 'before',
          content: '- Middle step',
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('- Second step'),
          removed: '',
          inserted: '- Middle step\n',
        }),
      );
    });

    it('should insert a table row written by the library', () => {
      const [row] = select(parse('| Build | green |\n| --- | --- |'), {
        node: 'common:tableRow',
      });

      const result = patch(board, [
        {
          action: 'insert',
          target: { node: 'common:tableRow', row: 'Tests' },
          position: 'after',
          content: row!.node,
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('\n\n- First step'),
          removed: '',
          inserted: '\n| Build | green |',
        }),
      );
    });

    it('should insert a cell beside another cell', () => {
      const source = '| a | b |\n| --- | --- |\n| x |\n';

      const result = patch(source, [
        {
          action: 'insert',
          target: select(parse(source), { node: 'common:tableCell' })[2]!,
          position: 'after',
          content: select(parse('| z |\n| --- |'), {
            node: 'common:tableCell',
          })[0]!.node,
        },
      ]);

      expect(result.source).toBe('| a | b |\n| --- | --- |\n| x | z |\n');
    });

    it('should insert inline content beside an inline node', () => {
      const result = patch(board, [
        {
          action: 'insert',
          target: { node: 'common:text', where: { seen: true } },
          position: 'after',
          content: select(parse('x *all* y'), { node: 'common:emphasis' })[0]!
            .node,
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf('{seen: true}') + '{seen: true}'.length,
          removed: '',
          inserted: '*all*',
        }),
      );
    });

    it('should insert a first child before the first child of a block', () => {
      const result = patch(board, [
        {
          action: 'insert',
          target: { ref: 'lane-doing' },
          position: 'first',
          content: 'Lane notes.',
        },
      ]);

      expect(result.source).toBe(
        splice(board, {
          start: board.indexOf(':: state:card {status: open'),
          removed: '',
          inserted: 'Lane notes.\n\n  ',
        }),
      );
    });

    it('should insert a last child after the last child of a block', () => {
      const result = patch(plan, [
        {
          action: 'insert',
          target: { ref: 'preamble-remainder' },
          position: 'last',
          content: 'Then ship.\nQuickly.',
        },
      ]);

      expect(result.source).toBe(
        splice(plan, {
          start: plan.indexOf('design note.') + 'design note.'.length,
          removed: '',
          inserted: '\n\n  Then ship.\n  Quickly.',
        }),
      );
    });

    it('should open the body of an empty named block for its first child', () => {
      const source = '# T\n\n:: state:lane #empty\n\nAfter.\n';

      const result = patch(source, [
        {
          action: 'insert',
          target: { ref: 'empty' },
          position: 'first',
          content: 'Child.',
        },
      ]);

      expect(result.source).toBe(
        '# T\n\n:: state:lane #empty\n  Child.\n\nAfter.\n',
      );
    });

    it('should refuse a child insertion into a leaf node', () => {
      expect(
        refusal(() =>
          patch('Text\n\n---\n', [
            {
              action: 'insert',
              target: { node: 'common:thematicBreak' },
              position: 'last',
              content: 'x',
            },
          ]),
        ),
      ).toMatchObject({ code: 'unsupported' });
    });

    it('should refuse a child insertion into several nodes', () => {
      expect(
        refusal(() =>
          patch(board, [
            {
              action: 'insert',
              target: { node: 'common:listItem' },
              position: 'last',
              content: 'x',
            },
          ]),
        ),
      ).toMatchObject({ code: 'ambiguous' });
    });

    it('should refuse to replace the document root', () => {
      expect(
        refusal(() =>
          patch(board, [{ action: 'remove', target: { node: 'state:board' } }]),
        ),
      ).toMatchObject({ code: 'unsupported' });
    });
  });

  describe('text edits', () => {
    it('should replace text that occurs once in the target', () => {
      const result = patch(overview, [
        {
          action: 'replaceText',
          target: { ref: 'awaiting-atlas-billing' },
          search: 'legal prose',
          replacement: 'allowed prose',
        },
      ]);

      expect(result.source).toBe(
        splice(overview, {
          start: overview.indexOf('legal prose'),
          removed: 'legal prose',
          inserted: 'allowed prose',
        }),
      );
    });

    it('should refuse text that occurs several times', () => {
      expect(
        refusal(() =>
          patch(board, [
            {
              action: 'replaceText',
              target: { ref: 'card-a' },
              search: 't',
              replacement: 'T',
            },
          ]),
        ),
      ).toMatchObject({ code: 'ambiguous' });
    });

    it('should refuse text that does not occur', () => {
      expect(
        refusal(() =>
          patch(board, [
            {
              action: 'replaceText',
              target: { ref: 'card-a' },
              search: 'zzz',
              replacement: 'T',
            },
          ]),
        ),
      ).toMatchObject({ code: 'no-match' });
    });

    it('should refuse an empty search text', () => {
      expect(() =>
        patch(board, [
          {
            action: 'replaceText',
            target: { ref: 'card-a' },
            search: '',
            replacement: 'T',
          },
        ]),
      ).toThrow(
        new TypeError('The text to replace must be a nonempty string.'),
      );
    });
  });

  describe('multi-line text', () => {
    it.for([
      [
        'code in a list item',
        '- ```\n  x\n  ```\n',
        'common:code',
        'a\nb',
        '- ```\n  a\n  b\n  ```\n',
      ],
      [
        'code in a blockquote',
        '> ```\n> x\n> ```\n',
        'common:code',
        'a\nb',
        '> ```\n> a\n> b\n> ```\n',
      ],
      [
        'a paragraph in a list item',
        '- Para x\n',
        'common:paragraph',
        'a\nb',
        '- Para a\n  b\n',
      ],
      [
        'a paragraph in a blockquote',
        '> Para x\n',
        'common:paragraph',
        'a\r\nb',
        '> Para a\n> b\n',
      ],
      [
        'code inside a target list item',
        '- item\n\n  ```\n  x\n  ```\n',
        'common:listItem',
        'a\nb',
        '- item\n\n  ```\n  a\n  b\n  ```\n',
      ],
      [
        'code inside a target blockquote',
        '> ```\n> x\n> ```\n',
        'common:blockquote',
        'a\nb',
        '> ```\n> a\n> b\n> ```\n',
      ],
      [
        'indented code',
        'p\n\n    x\n',
        'common:code',
        'a\nb',
        'p\n\n    a\n    b\n',
      ],
      [
        'indented code in a list item',
        '- item\n\n      x\n',
        'common:code',
        'a\nb',
        '- item\n\n      a\n      b\n',
      ],
      [
        'indented code that opens like a fence',
        'p\n\n    ```x\n',
        'common:code',
        'a\nb',
        'p\n\n    ```a\n    b\n',
      ],
      [
        'annotated code',
        ':: { k: 1 }\n```js\nx\n```\n',
        'common:code',
        'a\nb',
        ':: { k: 1 }\n```js\na\nb\n```\n',
      ],
      [
        'annotated code inside a target root',
        ':: { k: 1 }\n```js\nx\n```\n',
        'common:root',
        'a\nb',
        ':: { k: 1 }\n```js\na\nb\n```\n',
      ],
      [
        'annotated code in a list item',
        '- item\n\n  :: { k: 1 }\n  ```js\n  x\n  ```\n',
        'common:code',
        'a\nb',
        '- item\n\n  :: { k: 1 }\n  ```js\n  a\n  b\n  ```\n',
      ],
      [
        'annotated code inside a target list item',
        '- item\n\n  :: { k: 1 }\n  ```js\n  x\n  ```\n',
        'common:listItem',
        'a\nb',
        '- item\n\n  :: { k: 1 }\n  ```js\n  a\n  b\n  ```\n',
      ],
      [
        'annotated code in a blockquote',
        '> :: { k: 1 }\n> ```js\n> x\n> ```\n',
        'common:code',
        'a\nb',
        '> :: { k: 1 }\n> ```js\n> a\n> b\n> ```\n',
      ],
    ] as const)(
      'should continue each new line in %s',
      ([, source, node, replacement, expected]) => {
        const result = patch(source, [
          {
            action: 'replaceText',
            target: { node },
            search: 'x',
            replacement,
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );
  });

  describe('targets', () => {
    it('should accept a select match that still describes the source', () => {
      const [match] = select(parse(stream), { ref: 'submission' });

      const result = patch(stream, [
        {
          action: 'setAttribute',
          target: match!,
          key: 'delivery',
          value: 'docs',
        },
      ]);

      expect(
        select(result.document, { ref: 'submission' })[0]?.node.attributes,
      ).toEqual(expect.objectContaining({ delivery: 'docs' }));
    });

    it('should refuse a stale select match', () => {
      const [match] = select(parse(stream), { ref: 'submission' });
      const edited = stream.replace(
        '# Typed state contract',
        '# Typed contract',
      );

      expect(
        refusal(() => patch(edited, [{ action: 'remove', target: match! }])),
      ).toMatchObject({ code: 'stale' });
    });

    it('should refuse a match whose path no longer exists', () => {
      expect(
        refusal(() =>
          patch('Text.\n', [
            {
              action: 'remove',
              target: { node: {} as never, path: ['children', 4] },
            },
          ]),
        ),
      ).toMatchObject({ code: 'stale' });
    });

    it('should refuse a query that matches nothing', () => {
      expect(
        refusal(() =>
          patch(board, [{ action: 'remove', target: { ref: 'missing' } }]),
        ),
      ).toMatchObject({ code: 'no-match' });
    });

    it('should refuse matches that are not one sibling run', () => {
      expect(() =>
        patch(board, [{ action: 'remove', target: { node: 'state:card' } }]),
      ).not.toThrow();
      expect(
        refusal(() =>
          patch(board, [
            { action: 'remove', target: { node: 'common:heading' } },
          ]),
        ),
      ).toMatchObject({ code: 'ambiguous' });
    });

    it('should refuse several nodes for an edit that needs one', () => {
      expect(
        refusal(() =>
          patch(board, [
            {
              action: 'replaceText',
              target: { node: 'state:card' },
              search: 'x',
              replacement: 'y',
            },
          ]),
        ),
      ).toMatchObject({ code: 'ambiguous' });
    });

    it('should refuse a node without source offsets', () => {
      const source = 'Text.\n';

      expect(
        refusal(() =>
          patch(
            source,
            [{ action: 'remove', target: { node: 'common:text' } }],
            {
              onNode: (node) =>
                node.type === 'text' ? { ...node, range: undefined } : node,
            },
          ),
        ),
      ).toMatchObject({ code: 'unsupported' });
    });
  });

  describe('batches', () => {
    it('should apply edits across the document as one batch', () => {
      const result = patch(board, [
        {
          action: 'setAttribute',
          target: { ref: 'card-a' },
          key: 'status',
          value: 'done',
        },
        { action: 'remove', target: { node: 'common:strong' } },
        {
          action: 'setAttribute',
          target: { node: 'state:board' },
          key: 'sprint',
          value: 4,
        },
      ]);

      expect(result.source).toBe(
        board
          .replace('{status: open, points: 3}', '{status: done, points: 3}')
          .replace('**fixtures** ', '')
          .replace('---\n# Board', 'sprint: 4\n---\n# Board'),
      );
    });

    it('should refuse overlapping edits', () => {
      expect(
        refusal(() =>
          patch(board, [
            { action: 'remove', target: { ref: 'card-a' } },
            {
              action: 'setAttribute',
              target: { ref: 'link-a' },
              key: 'a',
              value: 1,
            },
          ]),
        ),
      ).toMatchObject({ code: 'overlap', edit: 1 });
    });

    it('should refuse two insertions at one offset', () => {
      expect(
        refusal(() =>
          patch(board, [
            {
              action: 'insert',
              target: { ref: 'card-a' },
              position: 'before',
              content: 'A.',
            },
            {
              action: 'insert',
              target: { ref: 'lane-doing' },
              position: 'first',
              content: 'B.',
            },
          ]),
        ),
      ).toMatchObject({ code: 'overlap', edit: 1 });
    });

    it('should throw the parser error when the result does not parse', () => {
      expect(() =>
        patch(board, [
          {
            action: 'replace',
            target: { ref: 'card-b' },
            content: ':: state:card {a: [}',
          },
        ]),
      ).toThrow(ParseError);
    });

    it('should throw the validation error when the result violates the schema', () => {
      expect(() =>
        patch(
          board,
          [
            {
              action: 'setAttribute',
              target: { ref: 'card-a' },
              key: 'points',
              value: 'many',
            },
          ],
          {
            schema: {
              nodes: {
                'state:card': { additionalAttributes: false, attributes: {} },
              },
            },
          },
        ),
      ).toThrow(ValidationError);
    });

    it('should return the document when the result satisfies the schema', () => {
      const result = patch(
        board,
        [
          {
            action: 'setAttribute',
            target: { ref: 'card-a' },
            key: 'points',
            value: 5,
          },
        ],
        { schema: { nodes: { 'state:card': {} } } },
      );

      expect(
        select(result.document, { ref: 'card-a' })[0]?.node.attributes,
      ).toEqual({
        status: 'open',
        points: 5,
      });
    });

    it('should keep CRLF line breaks in inserted lines', () => {
      const source = '# T\r\n\r\nOne.\r\n';

      const result = patch(source, [
        {
          action: 'insert',
          target: { node: 'common:heading' },
          position: 'after',
          content: 'A.\nB.',
        },
      ]);

      expect(result.source).toBe('# T\r\n\r\nA.\r\nB.\r\n\r\nOne.\r\n');
    });
  });

  describe('malformed edits', () => {
    it.each([
      ['a non-array batch', {} as never, 'Patch edits must be an array.'],
      [
        'an unknown action',
        [{ action: 'move', target: {} }] as never,
        'A patch edit needs an action among replace, remove, insert, setAttribute, deleteAttribute, replaceText.',
      ],
      [
        'a missing target',
        [{ action: 'remove' }] as never,
        'A patch edit needs a target match or query.',
      ],
      [
        'an unknown position',
        [
          { action: 'insert', target: {}, position: 'inside', content: 'x' },
        ] as never,
        'An insert position must be one of before, after, first, last.',
      ],
      [
        'missing content',
        [{ action: 'replace', target: {}, content: 3 }] as never,
        'Patch content must be source text or nodes.',
      ],
      [
        'empty node content',
        [{ action: 'replace', target: {}, content: [] }] as never,
        'Patch content must not be blank text or an empty list; remove the target instead.',
      ],
      [
        'blank source content',
        [
          { action: 'insert', target: {}, position: 'after', content: ' \n' },
        ] as never,
        'Patch content must not be blank text or an empty list; remove the target instead.',
      ],
      [
        'a sparse array value',
        [
          {
            action: 'setAttribute',
            target: {},
            key: 'a',
            // eslint-disable-next-line no-sparse-arrays -- the hole is the case
            value: [1, , 2],
          },
        ] as never,
        'An attribute value must be JSON: finite numbers with safe integers, strings, booleans, null, arrays and plain objects; delete the attribute instead of setting undefined.',
      ],
      [
        'an undefined value',
        [{ action: 'setAttribute', target: {}, key: 'a' }] as never,
        'An attribute value must be JSON: finite numbers with safe integers, strings, booleans, null, arrays and plain objects; delete the attribute instead of setting undefined.',
      ],
      [
        'an empty key',
        [{ action: 'deleteAttribute', target: {}, key: '' }] as never,
        'An attribute key must be a nonempty string.',
      ],
    ])('should reject %s', (_, edits, message) => {
      expect(() => patch(board, edits)).toThrow(new TypeError(message));
    });
  });

  describe('round trips', () => {
    it('should let select find the edited node with its new attributes', () => {
      const result = patch(overview, [
        {
          action: 'setAttribute',
          target: { ref: 'stream-atlas-billing' },
          key: 'phase',
          value: 'reviewing',
        },
      ]);

      expect(
        select(result.document, { where: { phase: 'reviewing' } }).map(
          ({ node }) => node.ref,
        ),
      ).toEqual(['stream-atlas-billing']);
    });

    it('should keep the hash of every untouched node', () => {
      const before = parse(stream);
      const result = patch(stream, [
        {
          action: 'setAttribute',
          target: { ref: 'task-JSN' },
          key: 'status',
          value: 'done',
        },
      ]);
      const untouched = [
        'task-LFE',
        'note-zod-only',
        'submission',
        'completion',
      ];

      expect(
        untouched.map((ref) => hash(result.document.get(ref, 'state')!)),
      ).toEqual(untouched.map((ref) => hash(before.get(ref, 'state')!)));
      expect(hash(result.document.get('task-JSN', 'state')!)).not.toBe(
        hash(before.get('task-JSN', 'state')!),
      );
    });
  });

  describe('edge inputs', () => {
    const edit = (value: unknown): never[] => [value] as never[];

    it.each([null, 'replace', 42])(
      'should refuse the non-object edit %j as a malformed edit',
      (value) => {
        expect(() => patch('x\n', edit(value))).toThrow(TypeError);
      },
    );

    it('should apply an insertion and a replacement that start at one offset', () => {
      const result = patch('# T\n\nOne.\n', [
        {
          action: 'insert',
          target: { node: 'common:paragraph' },
          position: 'before',
          content: 'Zero.',
        },
        {
          action: 'replace',
          target: { node: 'common:paragraph' },
          content: 'Uno.',
        },
      ]);

      expect(result.source).toBe('# T\n\nZero.\n\nUno.\n');
    });

    it('should leave an unannotated node unchanged when deleting an attribute', () => {
      const result = patch('Hello.\n', [
        {
          action: 'deleteAttribute',
          target: { node: 'common:paragraph' },
          key: 'a',
        },
      ]);

      expect(result.source).toBe('Hello.\n');
    });

    it('should drop a header mapping written right after its selector', () => {
      const result = patch('::note{a: 1} #id\nbody\n', [
        { action: 'deleteAttribute', target: { ref: 'id' }, key: 'a' },
      ]);

      expect(result.source).toBe('::note #id\nbody\n');
    });

    it.each(['::#id\nbody\n', ':: #id\nbody\n'])(
      'should space a new header mapping from the reference in %j',
      (source) => {
        const result = patch(source, [
          {
            action: 'setAttribute',
            target: { ref: 'id' },
            key: 'a',
            value: 1,
          },
        ]);

        expect(result.source).toBe(':: { a: 1 } #id\nbody\n');
      },
    );

    it('should fill an empty flow front matter', () => {
      const result = patch('---\n{}\n---\nx\n', [
        {
          action: 'setAttribute',
          target: { node: 'common:root' },
          key: 'a',
          value: 1,
        },
      ]);

      expect(result.source).toBe('---\n{ a: 1 }\n---\nx\n');
    });

    it('should fill a flow front matter key written without a value', () => {
      const result = patch('---\n{a: }\n---\nx\n', [
        {
          action: 'setAttribute',
          target: { node: 'common:root' },
          key: 'a',
          value: 1,
        },
      ]);

      expect(result.source).toBe('---\n{a: 1 }\n---\nx\n');
    });

    it('should remove a block with its CRLF line breaks', () => {
      const source = 'One.\r\n\r\nTwo.\r\n';

      const result = patch(source, [
        {
          action: 'remove',
          target: select(parse(source), { node: 'common:paragraph' })[0]!,
        },
      ]);

      expect(result.source).toBe('Two.\r\n');
    });

    it('should remove a final block that has no line break after it', () => {
      const source = 'One.\n\nTwo.';

      const result = patch(source, [
        {
          action: 'remove',
          target: select(parse(source), { node: 'common:paragraph' })[1]!,
        },
      ]);

      expect(result.source).toBe('One.\n');
    });

    it('should remove a final table row that has no line break after it', () => {
      const source = '| a |\n| --- |\n| x |';

      const result = patch(source, [
        {
          action: 'remove',
          target: select(parse(source), { node: 'common:tableRow' })[1]!,
        },
      ]);

      expect(result.source).toBe('| a |\n| --- |\n');
    });
  });

  describe('node content rendering', () => {
    const table = '| a | b |\n| --- | --- |\n| x | y |\n';
    const pick = (source: string, node: `${string}:${string}`, index = 0) =>
      select(parse(source), { node })[index]!.node;

    it('should write a blank line of a block body as an empty line', () => {
      const result = patch('A.\n', [
        {
          action: 'insert',
          target: { node: 'common:paragraph' },
          position: 'after',
          content: pick(':: state:card\n  One\n\n  Two\n', 'state:card'),
        },
      ]);

      expect(result.source).toBe('A.\n\n:: state:card\n  One\n\n  Two\n;;\n');
    });

    it('should insert a list item written from a node', () => {
      const result = patch('- a\n- b\n', [
        {
          action: 'insert',
          target: select(parse('- a\n- b\n'), { node: 'common:listItem' })[0]!,
          position: 'after',
          content: pick('- z\n', 'common:listItem'),
        },
      ]);

      expect(result.source).toBe('- a\n- z\n- b\n');
    });

    it('should write the classification of an application node alone', () => {
      const result = patch('One.\n', [
        {
          action: 'replace',
          target: { node: 'common:paragraph' },
          content: pick(':: state:note #n\n  hi\n', 'state:note'),
        },
      ]);

      expect(result.source).toBe(':: state:note #n\n  hi\n');
    });

    it('should write the kind, attributes and reference of a cell', () => {
      const cell = pick(
        '| a |\n| --- |\n| :: state:cell {c: 1} #c1 x ;; | y |\n',
        'state:tableCell',
      );

      const source = '| a | b |\n| --- | --- |\n| x |\n';

      const result = patch(source, [
        {
          action: 'insert',
          target: select(parse(source), { node: 'common:tableCell' })[2]!,
          position: 'after',
          content: cell,
        },
      ]);

      expect(result.source).toBe(
        '| a | b |\n| --- | --- |\n| x | :: state:cell { c: 1 } #c1 x ;; |\n',
      );
    });

    it('should write the attributes and reference of a row', () => {
      const row = pick(
        '| a | b |\n| --- | --- |\n:: {a: 1} #r1 | x | z |\n',
        'common:tableRow',
        1,
      );

      const result = patch(table, [
        {
          action: 'insert',
          target: select(parse(table), { node: 'common:tableRow' })[1]!,
          position: 'after',
          content: row,
        },
      ]);

      expect(result.source).toBe(`${table}:: { a: 1 } #r1 | x | z |\n`);
    });
  });

  describe('attribute values', () => {
    const block = '# T\n\n:: state:card {status: open} #c\n  Body text.\n';
    const cell =
      '| A | B |\n| --- | --- |\n| x | :state:status[green]{run: 41}#s |\n';
    const frontMatter =
      '---\nkind: state\ntype: t\nowner: me # keep\n---\n# T\n';

    it.each([
      'a}b',
      'a,b',
      'a: b',
      '#x',
      "it's",
      'say "hi"',
      'l1\nl2',
      '日本 🎉',
      42,
      '42',
      true,
      'true',
      null,
      'null',
      [1, 'a,b', '}'],
      { x: { y: '}' } },
      '',
      ' lead',
      '- dash',
      '[x]',
      'a | b',
      '2026-12-05',
      'yes',
      'a]b',
      String.raw`a\b`,
      -0,
      0.1,
      'a #b',
      'a\r\nb',
    ] as readonly unknown[])(
      'should write %j so it reads back in every mapping',
      (value) => {
        for (const [source, target] of [
          [block, { ref: 'c' }],
          [cell, { ref: 's' }],
          [frontMatter, { node: 'state:t' }],
        ] satisfies Array<[string, NodeQuery]>) {
          const result = patch(source, [
            { action: 'setAttribute', target, key: 'k', value: value as never },
          ]);

          const [found] = select(result.document, target);

          expect(found?.node).toHaveProperty(['attributes', 'k'], value);
        }
      },
    );

    it.each([
      ['NaN', NaN],
      ['infinity', Infinity],
      ['an unsafe integer', 1e21],
      ['a function', () => 1],
      ['a date', new Date(0)],
      ['an undefined entry', { a: undefined }],
      ['a bigint', 1n],
      ['a class instance', new Map()],
      [
        'a cycle',
        (() => {
          const cycle: Record<string, unknown> = {};
          cycle.self = cycle;

          return cycle;
        })(),
      ],
    ])('should reject %s as an attribute value', (_, value) => {
      expect(() =>
        patch(block, [
          {
            action: 'setAttribute',
            target: { ref: 'c' },
            key: 'k',
            value: value as never,
          },
        ]),
      ).toThrow(TypeError);
    });

    it.each([
      ['undefined', undefined],
      ['a number', 7],
    ])('should reject %s as replacement text', (_, replacement) => {
      expect(() =>
        patch(block, [
          {
            action: 'replaceText',
            target: { ref: 'c' },
            search: 'Body',
            replacement: replacement as never,
          },
        ]),
      ).toThrow(TypeError);
    });

    it('should refuse to change one key twice in a batch', () => {
      const set = (value: string) =>
        ({
          action: 'setAttribute',
          target: { ref: 'c' },
          key: 'status',
          value,
        }) as const;

      expect(refusal(() => patch(block, [set('a'), set('b')]))).toMatchObject({
        code: 'ambiguous',
        edit: 1,
      });
      expect(
        refusal(() =>
          patch(block, [
            set('a'),
            { action: 'deleteAttribute', target: { ref: 'c' }, key: 'status' },
          ]),
        ),
      ).toMatchObject({ code: 'ambiguous', edit: 1 });
    });

    it('should search only the content of a node, never its annotation', () => {
      expect(
        refusal(() =>
          patch(block, [
            {
              action: 'replaceText',
              target: { ref: 'c' },
              search: 'state:card',
              replacement: 'state:note',
            },
          ]),
        ),
      ).toMatchObject({ code: 'no-match' });
    });

    it('should refuse text whose occurrences overlap', () => {
      expect(
        refusal(() =>
          patch(':: state:card #c\n  aaa\n', [
            {
              action: 'replaceText',
              target: { ref: 'c' },
              search: 'aa',
              replacement: 'b',
            },
          ]),
        ),
      ).toMatchObject({ code: 'ambiguous' });
    });

    it('should search a childless node after its annotation', () => {
      const result = patch(':: {lang: x}\n```js\nx\n```\n', [
        {
          action: 'replaceText',
          target: { node: 'common:code' },
          search: 'x',
          replacement: 'y',
        },
      ]);

      expect(result.source).toBe(':: {lang: x}\n```js\ny\n```\n');
    });
  });

  describe('annotation fallbacks', () => {
    it.each([
      ['a thematic break', 'Para.\n\n---\n\nEnd.\n', 'common:thematicBreak'],
      ['an indented code block', 'Para.\n\n    code\n', 'common:code'],
      ['text with an unbalanced bracket', 'a]b text\n', 'common:text'],
    ] as const)('should refuse to annotate %s', (_, source, node) => {
      expect(
        refusal(() =>
          patch(source, [
            { action: 'setAttribute', target: { node }, key: 'a', value: 1 },
          ]),
        ),
      ).toMatchObject({ code: 'unsupported', edit: 0 });
    });

    it.for([
      [
        'a fenced code block',
        '```js\nx\n```\n',
        'common:code',
        0,
        ':: { a: 1 }\n```js\nx\n```\n',
      ],
      [
        'a setext heading',
        'Title\n=====\n',
        'common:heading',
        0,
        ':: { a: 1 }\nTitle\n=====\n',
      ],
      [
        'a paragraph in a blockquote',
        '> One.\n>\n> Two.\n',
        'common:paragraph',
        1,
        '> One.\n>\n> :: { a: 1 }\n> Two.\n',
      ],
      [
        'a middle list item',
        '- one\n- two\n',
        'common:listItem',
        1,
        '- one\n:: { a: 1 }\n- two\n',
      ],
      [
        'a table cell',
        '| a | b |\n| --- | --- |\n| x | y |\n',
        'common:tableCell',
        2,
        '| a | b |\n| --- | --- |\n| :: { a: 1 } x ;; | y |\n',
      ],
      [
        'text with escaped brackets',
        'a \\[b\\] c\n',
        'common:text',
        0,
        ':[a \\[b\\] c]{ a: 1 }\n',
      ],
      [
        'text with literal brackets',
        'x [y] z\n',
        'common:text',
        0,
        ':[x [y] z]{ a: 1 }\n',
      ],
      [
        'multi-line text',
        'First line\nsecond line.\n',
        'common:text',
        0,
        ':[First line\nsecond line.]{ a: 1 }\n',
      ],
    ] as const)('should annotate %s', ([, source, node, index, expected]) => {
      const result = patch(source, [
        {
          action: 'setAttribute',
          target: select(parse(source), { node })[index]!,
          key: 'a',
          value: 1,
        },
      ]);

      expect(result.source).toBe(expected);
    });

    it('should refuse an annotation that parses as another one', () => {
      expect(
        refusal(() =>
          patch('See *e*#tag now.\n', [
            {
              action: 'setAttribute',
              target: { node: 'common:emphasis' },
              key: 'm',
              value: 1,
            },
          ]),
        ),
      ).toMatchObject({ code: 'invalid-result', edit: 0 });
    });
  });

  describe('list items', () => {
    const item = (source: string, index: number) =>
      select(parse(source), { node: 'common:listItem' })[index]!;

    describe('in the one-line annotation form', () => {
      const source = ':: {reviewed: true} #first - First ;;\n- Second\n';

      it.for([
        ['remove it', { action: 'remove' }, '- Second\n'],
        [
          'insert after it',
          { action: 'insert', position: 'after', content: '- mid' },
          ':: {reviewed: true} #first - First ;;\n- mid\n- Second\n',
        ],
        [
          'set its attribute',
          { action: 'setAttribute', key: 'reviewed', value: false },
          ':: {reviewed: false} #first - First ;;\n- Second\n',
        ],
        [
          'insert node content after it',
          {
            action: 'insert',
            position: 'after',
            content: select(parse('* z\n'), { node: 'common:listItem' })[0]!
              .node,
          },
          ':: {reviewed: true} #first - First ;;\n- z\n- Second\n',
        ],
      ] as const)('should %s', ([, edit, expected]) => {
        const result = patch(source, [{ ...edit, target: item(source, 0) }]);

        expect(result.source).toBe(expected);
      });
    });

    it.for([
      ['a loose list', '- a\n\n- b\n', 0, '- a\n\n- new\n\n- b\n'],
      ['a loose list at its end', '- a\n\n- b\n', 1, '- a\n\n- b\n\n- new\n'],
      [
        'a loose list with CRLF',
        '- a\r\n\r\n- b\r\n',
        1,
        '- a\r\n\r\n- b\r\n\r\n- new\r\n',
      ],
      ['a loose list with bare CR', '- a\r\r- b\r', 1, '- a\r\r- b\r\r- new\r'],
      ['a tight list', '- a\n- b\n', 0, '- a\n- new\n- b\n'],
      ['a list of one item', '- a\n', 0, '- a\n- new\n'],
    ] as const)(
      'should space an inserted item as its neighbours in %s',
      ([, source, index, expected]) => {
        const result = patch(source, [
          {
            action: 'insert',
            target: item(source, index),
            position: 'after',
            content: '- new',
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      [
        'an ordered item',
        '1. one\n2) two\n2) three\n',
        1,
        '1. one\n2) two\n2) two\n2) three\n',
      ],
      ['a starred item', '* one\n* two\n', 0, '* one\n* one\n* two\n'],
      [
        'an item in a blockquote',
        '> - one\n> :: {a: 1}\n> - two\n',
        1,
        '> - one\n> :: {a: 1}\n> - two\n> - two\n',
      ],
    ] as const)(
      'should write %s with the marker of its neighbour',
      ([, source, index, expected]) => {
        const target = item(source, index);
        const copy = { ...target.node, attributes: {} };

        const result = patch(source, [
          {
            action: 'insert',
            target,
            position: 'after',
            content: copy,
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should write a loose item with a blank line inside it', () => {
      const source = '10. ten\n';
      const content = item('- a\n\n  b\n', 0).node;

      const result = patch(source, [
        {
          action: 'insert',
          target: item(source, 0),
          position: 'after',
          content,
        },
      ]);

      expect(result.source).toBe('10. ten\n10. a\n\n    b\n');
    });

    it('should keep the annotation line of an item above its marker', () => {
      const source = '1. one\n2. two\n';
      const content = item(':: {a: 1}\n- x\n', 0).node;

      const result = patch(source, [
        {
          action: 'insert',
          target: item(source, 1),
          position: 'after',
          content,
        },
      ]);

      expect(result.source).toBe('1. one\n2. two\n:: { a: 1 }\n2. x\n');
    });

    it('should align the continuation lines of an item to a wide marker', () => {
      const source = '10. ten\n';
      const content = item('- a\n  - b\n', 0).node;

      const result = patch(source, [
        {
          action: 'insert',
          target: item(source, 0),
          position: 'after',
          content,
        },
      ]);

      expect(result.source).toBe('10. ten\n10. a\n    - b\n');
    });

    it.for([
      [
        'the only item with its list',
        'Intro.\n\n- only\n\nOutro.\n',
        [0],
        'Intro.\n\nOutro.\n',
      ],
      ['a middle item', '- one\n- two\n- three\n', [1], '- one\n- three\n'],
      [
        'a middle item of a loose list',
        '- one\n\n- two\n\n- three\n',
        [1],
        '- one\n\n- three\n',
      ],
      ['the last item of a loose list', '- one\n\n- two\n', [1], '- one\n'],
      ['every item one by one', 'A.\n\n- a\n- b\n\nB.\n', [0, 1], 'A.\n\nB.\n'],
    ] as const)('should remove %s', ([, source, indexes, expected]) => {
      const result = patch(
        source,
        indexes.map((index) => ({
          action: 'remove' as const,
          target: item(source, index),
        })),
      );

      expect(result.source).toBe(expected);
    });
  });

  describe('tables', () => {
    const table = '| H1 | H2 |\n| --- | --- |\n| a | b |\n| c | d |\n';
    const at = (node: `${string}:${string}`, index: number) =>
      select(parse(table), { node })[index]!;

    it.each([
      [
        'removing the header row',
        { action: 'remove', target: at('common:tableRow', 0) },
      ],
      [
        'inserting before the header row',
        {
          action: 'insert',
          position: 'before',
          target: at('common:tableRow', 0),
          content: '| x | y |',
        },
      ],
      [
        'inserting after the header row',
        {
          action: 'insert',
          position: 'after',
          target: at('common:tableRow', 0),
          content: '| x | y |',
        },
      ],
      [
        'inserting a first row',
        {
          action: 'insert',
          position: 'first',
          target: { node: 'common:table' },
          content: '| x | y |',
        },
      ],
      [
        'removing a header cell',
        { action: 'remove', target: at('common:tableCell', 0) },
      ],
      [
        'inserting beside a header cell',
        {
          action: 'insert',
          position: 'after',
          target: at('common:tableCell', 1),
          content: '| x |',
        },
      ],
      [
        'removing every cell of a row',
        {
          action: 'remove',
          target: {
            node: 'common:tableCell',
            within: { node: 'common:tableRow', row: 'a' },
          },
        },
      ],
    ] as const)('should refuse %s', (_, edit) => {
      expect(refusal(() => patch(table, [edit]))).toMatchObject({
        code: 'unsupported',
        edit: 0,
      });
    });

    it.each([
      ['a first cell', 2, '| H1 | H2 |\n| --- | --- |\n| b |\n| c | d |\n'],
      ['a last cell', 3, '| H1 | H2 |\n| --- | --- |\n| a |\n| c | d |\n'],
    ])('should remove %s with one pipe', (_, index, expected) => {
      const result = patch(table, [
        { action: 'remove', target: at('common:tableCell', index) },
      ]);

      expect(result.source).toBe(expected);
    });

    it('should refuse a row whose columns the table would change', () => {
      expect(
        refusal(() =>
          patch(table, [
            {
              action: 'insert',
              position: 'after',
              target: at('common:tableRow', 1),
              content: select(parse('| q |\n| --- |\n| r |\n'), {
                node: 'common:tableRow',
              })[1]!.node,
            },
          ]),
        ),
      ).toMatchObject({ code: 'invalid-result' });
    });

    it('should refuse a row with more cells than the table', () => {
      expect(
        refusal(() =>
          patch(table, [
            {
              action: 'insert',
              position: 'after',
              target: at('common:tableRow', 1),
              content: '| x | y | z |',
            },
          ]),
        ),
      ).toMatchObject({ code: 'invalid-result', edit: 0 });
    });

    describe('empty cells', () => {
      const source = '| a | b | c |\n| - | - | - |\n| LIB03 |  | open |\n';
      const cell = (index: number) =>
        select(parse(source), { node: 'common:tableCell' })[index]!;
      const row = (text: string) => `| a | b | c |\n| - | - | - |\n${text}\n`;

      it.for([
        [
          'replace text after an empty middle cell',
          {
            action: 'replaceText',
            target: cell(5),
            search: 'open',
            replacement: 'done',
          },
          '| LIB03 |  | done |',
        ],
        [
          'set an attribute on a cell after an empty middle cell',
          { action: 'setAttribute', target: cell(5), key: 'a', value: 1 },
          '| LIB03 |  | :: { a: 1 } open ;; |',
        ],
        [
          'set an attribute on a row holding an empty middle cell',
          {
            action: 'setAttribute',
            target: select(parse(source), { node: 'common:tableRow' })[1]!,
            key: 'a',
            value: 1,
          },
          ':: { a: 1 } | LIB03 |  | open |',
        ],
        [
          'annotate an empty cell',
          { action: 'setAttribute', target: cell(4), key: 'a', value: 1 },
          '| LIB03 | :: { a: 1 } ;; | open |',
        ],
        [
          'fill an empty cell from a string, keeping a leading #',
          { action: 'replace', target: cell(4), content: '#12' },
          '| LIB03 | #12 | open |',
        ],
        [
          'fill an empty cell from a node',
          {
            action: 'replace',
            target: cell(4),
            content: select(parse('| x |\n| - |\n| \\#12 |\n'), {
              node: 'common:tableCell',
            })[1]!.node,
          },
          '| LIB03 | #12 | open |',
        ],
        [
          'remove an empty middle cell',
          { action: 'remove', target: cell(4) },
          '| LIB03 | open |',
        ],
      ] as const)('should %s', ([, edit, expected]) => {
        const result = patch(source, [edit]);

        expect(result.source).toBe(row(expected));
      });

      it('should refuse a cell the table would cut', () => {
        expect(
          refusal(() =>
            patch(source, [
              {
                action: 'insert',
                position: 'after',
                target: cell(4),
                content: 'x',
              },
            ]),
          ),
        ).toMatchObject({ code: 'invalid-result', edit: 0 });
      });

      it('should fill a trailing empty cell', () => {
        const trailing = row('|  | Eli |  |');

        const result = patch(trailing, [
          {
            action: 'replace',
            target: select(parse(trailing), { node: 'common:tableCell' })[5]!,
            content: 'zz',
          },
        ]);

        expect(result.source).toBe(row('|  | Eli | zz |'));
      });

      it.for(['| a || c |', '| a | | c |', '| a |   | c |'])(
        'should fill the empty cell of %s with one space on each side',
        (written) => {
          const spaced = row(written);

          const result = patch(spaced, [
            {
              action: 'replace',
              target: select(parse(spaced), { node: 'common:tableCell' })[4]!,
              content: '#12',
            },
          ]);

          expect(result.source).toBe(row('| a | #12 | c |'));
        },
      );

      it('should refuse a replacement that writes a cell separator', () => {
        expect(
          refusal(() =>
            patch(source, [
              {
                action: 'replaceText',
                target: cell(5),
                search: 'open',
                replacement: 'blocked | waiting',
              },
            ]),
          ),
        ).toMatchObject({ code: 'invalid-result', edit: 0 });
      });

      it('should refuse an empty cell past the columns', () => {
        expect(
          refusal(() =>
            patch(source, [
              {
                action: 'insert',
                position: 'after',
                target: cell(5),
                content: cell(4).node,
              },
            ]),
          ),
        ).toMatchObject({ code: 'invalid-result', edit: 0 });
      });
    });

    describe('padding cells', () => {
      const source = '| a | b | c |\n| - | - | - |\n| x |\n';
      const cell = (index: number) =>
        select(parse(source), { node: 'common:tableCell' })[index]!;

      it.for([
        [
          'setting an attribute on',
          { action: 'setAttribute', target: cell(4), key: 'a', value: 1 },
        ],
        ['replacing', { action: 'replace', target: cell(5), content: 'y' }],
        [
          'inserting before',
          {
            action: 'insert',
            position: 'before',
            target: cell(5),
            content: 'y',
          },
        ],
      ] as const)('should refuse %s a padding cell', ([, edit]) => {
        expect(refusal(() => patch(source, [edit]))).toMatchObject({
          code: 'unsupported',
          edit: 0,
        });
      });

      it('should fill a short row beside its written cell', () => {
        const result = patch(source, [
          {
            action: 'insert',
            position: 'after',
            target: cell(3),
            content: 'y',
          },
        ]);

        expect(result.source).toBe('| a | b | c |\n| - | - | - |\n| x | y |\n');
      });
    });
  });

  describe('phrasing text', () => {
    it.for([
      ['a code span', 'Run :x[1]b` now\n', ' `cmd'],
      ['emphasis', 'Ship :x[1] by friday* ok\n', ' *now'],
    ] as const)(
      'should refuse inserted text that opens %s over its neighbours',
      ([, source, content]) => {
        expect(
          refusal(() =>
            patch(source, [
              {
                action: 'insert',
                position: 'after',
                target: { node: '*:x' },
                content,
              },
            ]),
          ),
        ).toMatchObject({ code: 'invalid-result', edit: 0 });
      },
    );

    it('should insert closed inline markup beside its neighbours', () => {
      const result = patch('Ship :x[1] by friday ok\n', [
        {
          action: 'insert',
          position: 'after',
          target: { node: '*:x' },
          content: ' *now*',
        },
      ]);

      expect(result.source).toBe('Ship :x[1] *now* by friday ok\n');
    });

    describe('inline content at the edge of a block', () => {
      const edges = readFixture('edges.mdcx');
      const inline = (node: `${string}:${string}`, index = 0) =>
        select(parse(edges), { node })[index]!;

      it.for([
        [
          'the start of a paragraph',
          inline('custom:x', 0),
          ':x[1] starts',
          'starts',
        ],
        [
          'the end of a heading',
          inline('state:status'),
          'LIB03 :state:status[open]{round: 1}',
          'LIB03',
        ],
        ['the end of a cell', inline('custom:x', 1), 'done :x[2] |', 'done |'],
        ['the end of a paragraph', inline('custom:y'), 'with :y[3]', 'with'],
      ] as const)(
        'should remove an inline node at %s',
        ([, target, written, left]) => {
          const result = patch(edges, [{ action: 'remove', target }]);

          expect(result.source).toBe(edges.replace(written, () => left));
        },
      );

      it.for([
        ['a paragraph', ':x[1] rest\n', 'rest\n'],
        ['an ATX heading', '## LIB03 :x[1]\n', '## LIB03\n'],
        ['a setext heading', 'Head :x[1]\n===\n', 'Head\n===\n'],
        ['a paragraph ending', 'rest :x[1]\n', 'rest\n'],
        ['a list item', '- item :x[1]\n', '- item\n'],
        ['a blockquote', '> quote :x[1]\n', '> quote\n'],
        ['a line', 'a\n:x[1] b\n', 'a\nb\n'],
        ['a line ending', 'a :x[1]\nb\n', 'a\nb\n'],
        ['a cell', '| a | :x[1] b |\n| - | - |\n', '| a | b |\n| - | - |\n'],
      ] as const)(
        'should leave no space at the edge of %s',
        ([, source, expected]) => {
          const result = patch(source, [
            { action: 'remove', target: { node: 'custom:x' } },
          ]);

          expect(result.source).toBe(expected);
        },
      );

      it.for([
        [
          'before',
          'the start of a paragraph',
          inline('custom:x', 0),
          'go ',
          'go :x[1] starts',
        ],
        [
          'after',
          'the end of a heading',
          inline('state:status'),
          ' now',
          '{round: 1} now',
        ],
        [
          'after',
          'the end of a cell',
          inline('custom:x', 1),
          ' ok',
          ':x[2] ok |',
        ],
        [
          'after',
          'the end of a paragraph',
          inline('custom:y'),
          ' tail ',
          ':y[3] tail ',
        ],
      ] as const)(
        'should insert text %s an inline node at %s',
        ([position, , target, content, written]) => {
          const result = patch(edges, [
            { action: 'insert', position, target, content },
          ]);

          expect(result.source).toContain(written);
        },
      );
    });

    it('should set an attribute beside text an edit reshapes across a node', () => {
      const source = 'foo :x[a] bar :y[b]\n';

      const result = patch(source, [
        {
          action: 'replaceText',
          target: { node: 'common:paragraph' },
          search: 'foo :x[a',
          replacement: 'foo :x[c',
        },
        {
          action: 'setAttribute',
          target: { node: 'custom:y' },
          key: 'k',
          value: 1,
        },
      ]);

      expect(result.source).toBe('foo :x[c] bar :y[b]{ k: 1 }\n');
    });

    it.for([
      ['the end', 'rest :x[1] :y[2]\n', 'rest\n'],
      ['the start', ':x[1] :y[2] rest\n', 'rest\n'],
      ['the middle with text beside one', 'a :x[1] b :y[2]\n', 'a b\n'],
      [
        'the end of a cell',
        '| h |\n| - |\n| a :x[1] :y[2] |\n',
        '| h |\n| - |\n| a |\n',
      ],
      [
        'two cells',
        '| h | i |\n| - | - |\n| a :x[1] | :y[2] d |\n',
        '| h | i |\n| - | - |\n| a | d |\n',
      ],
      ['an ATX closing sequence', '## a :x[1] :y[2] ##\n', '## a ##\n'],
      ['a backslash hard break', 'a :x[1] :y[2]\\\nd\n', 'a\\\nd\n'],
      ['the end of an emphasis', 'z *a :x[1] :y[2]* d\n', 'z *a* d\n'],
      ['the end of a link text', 'z [a :x[1] :y[2]](u) d\n', 'z [a](u) d\n'],
    ] as const)(
      'should remove two inline nodes that share spaces at %s',
      ([, source, expected]) => {
        const result = patch(source, [
          { action: 'remove', target: { node: 'custom:x' } },
          { action: 'remove', target: { node: 'custom:y' } },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      ['two spaces', 'a :x[1]  \nb\n', 'a  \nb\n'],
      ['a backslash', 'a :x[1]\\\nb\n', 'a\\\nb\n'],
    ] as const)(
      'should remove an inline node before a hard break written with %s',
      ([, source, expected]) => {
        const result = patch(source, [
          { action: 'remove', target: { node: 'custom:x' } },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      ['two spaces', 'a *b*  \nc\n'],
      ['a backslash', 'a *b*\\\nc\n'],
    ] as const)(
      'should replace an inline node before a hard break written with %s',
      ([, source]) => {
        const [target] = select(parse(source), { node: 'common:emphasis' });

        const result = patch(source, [
          { action: 'replace', target: target!, content: target!.node },
        ]);

        expect(result.source).toBe(source);
      },
    );

    it.for([
      ['the end', 'a :x[1] :x[2] :x[3]\n', 'a\n'],
      ['the start', ':x[1] :x[2] :x[3] d\n', 'd\n'],
      ['two places', 'a :x[1] :x[2] b :x[3] :x[4]\n', 'a b\n'],
    ] as const)(
      'should remove every inline node that spaces join at %s as one run',
      ([, source, expected]) => {
        const result = patch(
          source,
          select(parse(source), { node: 'custom:x' }).map((target) => ({
            action: 'remove' as const,
            target,
          })),
        );

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      ['a paragraph', 'a\n:x[1]\nc\n', 'a\nc\n'],
      ['a blockquote', '> a\n> :x[1]\n> c\n', '> a\n> c\n'],
      ['a list item', '- a\n  :x[1]\n  c\n', '- a\n  c\n'],
      ['the end of a blockquote', '> a\n> :x[1]\n', '> a\n'],
      ['the first line of a list item', '- :x[1]\n  c\n', '- c\n'],
      ['the end of a tight list item', '- a\n  :x[1]\n- c\n', '- a\n- c\n'],
      [
        'the end of a nested tight list item',
        '- x\n  - a\n    :x[1]\n  - c\n',
        '- x\n  - a\n  - c\n',
      ],
      ['the end of the source', 'a\n:x[1]', 'a\n'],
    ] as const)(
      'should remove an inline node alone on its line in %s with the line',
      ([, source, expected]) => {
        const result = patch(source, [
          { action: 'remove', target: { node: 'custom:x' } },
        ]);

        expect(result.source).toBe(expected);
        expect(hash(result.document)).toBe(hash(parse(expected)));
      },
    );

    it('should keep a text edit on the line after a removed line', () => {
      const result = patch('a\n:x[1]\nc\n', [
        { action: 'remove', target: { node: 'custom:x' } },
        {
          action: 'replaceText',
          target: { node: 'common:paragraph' },
          search: 'c',
          replacement: 'd',
        },
      ]);

      expect(result.source).toBe('a\nd\n');
    });

    it.for([
      ['after it', 'a :x[1]\n', 'x', 'after', 'a :y[2]\n'],
      ['before it', ':x[1] rest\n', 'x', 'before', ':y[2] rest\n'],
      ['after it in a line', 'a :x[1] c\n', 'x', 'after', 'a :y[2] c\n'],
      [
        'before the text after it',
        ':x[1] rest\n',
        'text1',
        'before',
        ':y[2] rest\n',
      ],
      ['after the text before it', 'a :x[1]\n', 'text0', 'after', 'a :y[2]\n'],
      ['on its own line', 'a\n:x[1]\nc\n', 'x', 'after', 'a\n:y[2]\nc\n'],
      ['in a heading', '## LIB03 :x[open]\n', 'x', 'after', '## LIB03 :y[2]\n'],
    ] as const)(
      'should insert into the place of a removed inline node %s',
      ([, source, anchor, position, expected]) => {
        const [match] = select(parse(source), { node: 'custom:x' });
        const texts = select(parse(source), { node: 'common:text' });
        const target =
          anchor === 'x' ? match! : texts[anchor === 'text0' ? 0 : 1]!;

        const result = patch(source, [
          { action: 'remove', target: match! },
          { action: 'insert', target, position, content: ':y[2]' },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should insert a node into the place of a removed inline node', () => {
      const result = patch('a *b*\n', [
        { action: 'remove', target: { node: 'common:emphasis' } },
        {
          action: 'insert',
          target: { node: 'common:emphasis' },
          position: 'after',
          content: select(parse('*x*\n'), { node: 'common:emphasis' })[0]!.node,
        },
      ]);

      expect(result.source).toBe('a *x*\n');
    });

    it.for([
      ['after the first', 'after', 0],
      ['before the second', 'before', 1],
    ] as const)(
      'should insert a node %s of two merged removals in their place',
      ([, position, index]) => {
        const source = 'a *b* *c* d\n';
        const targets = select(parse(source), { node: 'common:emphasis' });

        const result = patch(source, [
          ...targets.map((target) => ({ action: 'remove' as const, target })),
          {
            action: 'insert',
            target: targets[index]!,
            position,
            content: select(parse('*x*\n'), { node: 'common:emphasis' })[0]!
              .node,
          },
        ]);

        expect(result.source).toBe('a *x* d\n');
      },
    );

    it.for([
      ['a paragraph', 'a\n*b*\n\nq\n', 'common:paragraph', 'a\n\nn\n\nq\n'],
      ['a list', '- a\n  *b*\n\nq\n', 'common:list', '- a\n\nn\n\nq\n'],
      ['an unended paragraph', 'a\n*b*', 'common:paragraph', 'a\n\nn'],
    ] as const)(
      'should insert a block after %s whose last line an inline removal takes',
      ([, source, block, expected]) => {
        const result = patch(source, [
          { action: 'remove', target: { node: 'common:emphasis' } },
          {
            action: 'insert',
            target: select(parse(source), { node: block })[0]!,
            position: 'after',
            content: 'n',
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should keep a text edit after a block inserted where an inline removal takes the line', () => {
      const source = 'a\n*b*\n\nq\n';

      const result = patch(source, [
        { action: 'remove', target: { node: 'common:emphasis' } },
        {
          action: 'insert',
          target: select(parse(source), { node: 'common:paragraph' })[0]!,
          position: 'after',
          content: 'n',
        },
        {
          action: 'replaceText',
          target: select(parse(source), { node: 'common:paragraph' })[1]!,
          search: 'q',
          replacement: 'r',
        },
      ]);

      expect(result.source).toBe('a\n\nn\n\nr\n');
    });

    it('should insert an item after one whose last line an inline removal takes', () => {
      const source = '- a\n  *b*\n- c\n';

      const result = patch(source, [
        { action: 'remove', target: { node: 'common:emphasis' } },
        {
          action: 'insert',
          target: select(parse(source), { node: 'common:listItem' })[0]!,
          position: 'after',
          content: '- x',
        },
      ]);

      expect(result.source).toBe('- a\n- x\n- c\n');
    });

    it('should insert a last block into a blockquote whose last line an inline removal takes', () => {
      const result = patch('> a\n> *b*\n', [
        { action: 'remove', target: { node: 'common:emphasis' } },
        {
          action: 'insert',
          target: { node: 'common:blockquote' },
          position: 'last',
          content: 'n',
        },
      ]);

      expect(result.source).toBe('> a\n>\n> n\n');
    });

    it.for([
      ['a list item', '- *b*\n  *c*\n  d\n', '- d\n'],
      ['a paragraph', 'a\n*b*\n*c*\nd\n', 'a\nd\n'],
    ] as const)(
      'should remove inline nodes alone on consecutive lines of %s as one run',
      ([, source, expected]) => {
        const result = patch(
          source,
          select(parse(source), { node: 'common:emphasis' }).map((target) => ({
            action: 'remove' as const,
            target,
          })),
        );

        expect(result.source).toBe(expected);
      },
    );

    it('should keep the spaces a text edit writes in the middle of a line beside a removal', () => {
      const result = patch('a *b* c d\n', [
        { action: 'remove', target: { node: 'common:emphasis' } },
        {
          action: 'replaceText',
          target: { node: 'common:paragraph' },
          search: ' c',
          replacement: '  C',
        },
      ]);

      expect(result.source).toBe('a   C d\n');
    });

    it('should replace a text of spaces alone between two inline nodes with itself', () => {
      const source = 'word *b* *c*\n';
      const [target] = select(parse(source), {
        node: 'common:text',
      }).filter(({ node }) => (node as { value: string }).value === ' ');

      const result = patch(source, [
        { action: 'replace', target: target!, content: target!.node },
      ]);

      expect(result.source).toBe(source);
    });

    it.for([
      ['an emphasis', 'word *b* c\n', 'common:emphasis', 'word *b*_b_ c\n'],
      ['a strong', 'a **b** c\n', 'common:strong', 'a **b**__b__ c\n'],
      ['a bullet list', '- a\n', 'common:list', '- a\n\n+ a\n'],
      ['an ordered list', '1. a\n', 'common:list', '1. a\n\n1) a\n'],
    ] as const)(
      'should write a copy of %s beside it with another delimiter',
      ([, source, node, expected]) => {
        const [target] = select(parse(source), { node });

        const result = patch(source, [
          {
            action: 'insert',
            target: target!,
            position: 'after',
            content: target!.node,
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should replace an inline label written in directive form', () => {
      const source = 'Review :[notes]{seen: true}.\n';
      const [target] = select(parse(source), {
        node: 'common:text',
      }).filter(({ node }) => (node as { value: string }).value === 'notes');

      const result = patch(source, [
        {
          action: 'replaceText',
          target: target!,
          search: 'notes',
          replacement: 'zz',
        },
      ]);

      expect(result.source).toBe('Review :[zz]{seen: true}.\n');
    });

    it.for([
      [
        'before a blank line',
        '- item:\n\n  ```\n  x\n  ```\n',
        '- ```\n  x\n  ```\n',
      ],
      [
        'before an annotated block',
        '- item:\n\n  :: { k: 1 }\n  ```js\n  x\n  ```\n',
        '- :: { k: 1 }\n  ```js\n  x\n  ```\n',
      ],
    ] as const)(
      'should move the next block onto the marker line when removing a list item first paragraph %s',
      ([, source, expected]) => {
        const result = patch(source, [
          { action: 'remove', target: { node: 'common:paragraph' } },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      ['a paragraph', '> quote line\n', 'common:paragraph', '>\n'],
      ['fenced code', '> ```\n> x\n> ```\n', 'common:code', '>\n'],
    ] as const)(
      'should keep a blockquote whose only block, %s, is removed',
      ([, source, node, expected]) => {
        const result = patch(source, [{ action: 'remove', target: { node } }]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      ['before it', 'aa bb :x[1]\n', 'bb ', 'cc ', 'aa cc\n'],
      ['in a heading', '## Task one :x[1]\n', 'one ', 'two ', '## Task two\n'],
      ['after it', ':x[1] cc d\n', ' cc', ' xx', 'xx d\n'],
      ['after it in a line', 'a :x[1] cc d\n', ' cc', ' xx', 'a  xx d\n'],
    ] as const)(
      'should end a removal at a text edit over its spaces %s',
      ([, source, search, replacement, expected]) => {
        const result = patch(source, [
          { action: 'remove', target: { node: 'custom:x' } },
          {
            action: 'replaceText',
            target: {
              node: source.startsWith('#')
                ? 'common:heading'
                : 'common:paragraph',
            },
            search,
            replacement,
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      [
        'a paragraph and an inline node in it',
        'p\n\na *b* c\n\nq\n',
        'common:paragraph',
        1,
        'common:emphasis',
      ],
      [
        'a list item and its paragraph',
        '- a\n- b\n',
        'common:listItem',
        0,
        'common:paragraph',
      ],
      [
        'a blockquote and an inline node in it',
        'p\n\n> a *b*\n',
        'common:blockquote',
        0,
        'common:emphasis',
      ],
    ] as const)(
      'should refuse removals of %s as an overlap',
      ([, source, outer, index, inner]) => {
        expect(
          refusal(() =>
            patch(source, [
              {
                action: 'remove',
                target: select(parse(source), { node: outer })[index]!,
              },
              {
                action: 'remove',
                target: select(parse(source), { node: inner })[0]!,
              },
            ]),
          ),
        ).toMatchObject({ code: 'overlap', edit: 1 });
      },
    );

    it.for([
      [
        'apart',
        'a :x[b] c :y[d] e\n',
        'a :x',
        'a :z',
        'd] e',
        'd] f',
        'a :z[b] c :y[d] f\n',
      ],
      [
        'around one node',
        'a :x[b] c :y[d] e\n',
        'a :x',
        'a :z',
        'b] c',
        'b] k',
        'a :z[b] k :y[d] e\n',
      ],
    ] as const)(
      'should reshape nodes two text edits overlap %s',
      ([
        ,
        source,
        first,
        firstReplacement,
        second,
        secondReplacement,
        expected,
      ]) => {
        const result = patch(source, [
          {
            action: 'replaceText',
            target: { node: 'common:paragraph' },
            search: first,
            replacement: firstReplacement,
          },
          {
            action: 'replaceText',
            target: { node: 'common:paragraph' },
            search: second,
            replacement: secondReplacement,
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should read reshaped lines without their container prefix', () => {
      const result = patch('> a :x[1]\n> b zz\n', [
        {
          action: 'replaceText',
          target: { node: 'common:paragraph' },
          search: ':x[1]\n> b',
          replacement: ':x[2]\nc',
        },
      ]);

      expect(result.source).toBe('> a :x[2]\n> c zz\n');
    });

    it.for([
      [
        'a list item',
        '- ```\n  a\n  b\n  ```\n',
        'a\n  b',
        '- ```\n  x\n  ```\n',
      ],
      [
        'a blockquote',
        '> ```\n> a\n> b\n> ```\n',
        'a\n> b',
        '> ```\n> x\n> ```\n',
      ],
      ['indented code', 'p\n\n    a\n    b\n', 'a\n    b', 'p\n\n    x\n'],
      [
        'code after a tab the prefix partly consumes',
        '>\t\ta\n>\t\tb\n',
        'a\n>\t\tb',
        '>\t\tx\n',
      ],
    ] as const)(
      'should replace code text across the line prefixes of %s',
      ([, source, search, expected]) => {
        const result = patch(source, [
          {
            action: 'replaceText',
            target: { node: 'common:code' },
            search,
            replacement: 'x',
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      ['a shorter fence', '````\nfoo\n```', '````\nfoo\nx'],
      ['the other fence character', '~~~\nfoo\n```', '~~~\nfoo\nx'],
      ['a fence with text after it', '```\nfoo\n``` b', '```\nfoo\nx b'],
    ] as const)(
      'should read the last line of an unclosed code block as content when it is %s',
      ([, source, expected]) => {
        const result = patch(source, [
          {
            action: 'replaceText',
            target: { node: 'common:code' },
            search: '```',
            replacement: 'x',
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      ['indented past three spaces', '````\nfoo\n    ````', '````\nfoo\n    x'],
      ['inside a deeper blockquote', '> ````\n> > ````', '> ````\n> > x'],
    ] as const)(
      'should read a fence line %s as content of an unclosed code block',
      ([, source, expected]) => {
        const result = patch(source, [
          {
            action: 'replaceText',
            target: { node: 'common:code' },
            search: '````',
            replacement: 'x',
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should replace code text before a NUL character', () => {
      const result = patch('```\na\0b\n```\n', [
        {
          action: 'replaceText',
          target: { node: 'common:code' },
          search: 'a',
          replacement: 'x',
        },
      ]);

      expect(result.source).toBe('```\nx\0b\n```\n');
    });

    it('should close a code block with a longer fence of its character', () => {
      const result = patch('~~~\nfoo\n~~~~  \n', [
        {
          action: 'replaceText',
          target: { node: 'common:code' },
          search: 'foo',
          replacement: 'bar',
        },
      ]);

      expect(result.source).toBe('~~~\nbar\n~~~~  \n');
    });

    it('should replace code text that ends before a line prefix', () => {
      const result = patch('- ```\n  a\n  b\n  ```\n', [
        {
          action: 'replaceText',
          target: { node: 'common:code' },
          search: 'a\n',
          replacement: 'x\n',
        },
      ]);

      expect(result.source).toBe('- ```\n  x\n  b\n  ```\n');
    });

    it('should replace code text that ends its last line', () => {
      const result = patch('- item\n\n  ```\n  a\n  ```\n', [
        {
          action: 'replaceText',
          target: { node: 'common:listItem' },
          search: 'a\n',
          replacement: 'a\nb\n',
        },
      ]);

      expect(result.source).toBe('- item\n\n  ```\n  a\n  b\n  ```\n');
    });

    it('should apply two text edits to one code block', () => {
      const result = patch(':: { k: 1 }\n```\nab cd\n```\n', [
        {
          action: 'replaceText',
          target: { node: 'common:code' },
          search: 'ab',
          replacement: 'x\ny',
        },
        {
          action: 'replaceText',
          target: { node: 'common:code' },
          search: 'cd',
          replacement: 'z',
        },
      ]);

      expect(result.source).toBe(':: { k: 1 }\n```\nx\ny z\n```\n');
    });

    it('should let a text edit drop a node it overlaps', () => {
      const result = patch('a :x[1] :y[2]\n', [
        {
          action: 'replaceText',
          target: { node: 'common:paragraph' },
          search: 'a :x[1]',
          replacement: 'a x',
        },
        {
          action: 'setAttribute',
          target: { node: 'custom:y' },
          key: 'k',
          value: 1,
        },
      ]);

      expect(result.source).toBe('a x :y[2]{ k: 1 }\n');
    });

    it('should blame a text edit that reshapes a node another edit targets', () => {
      const source = 'foo :x[a] bar :y[b]\n';

      expect(
        refusal(() =>
          patch(source, [
            {
              action: 'replaceText',
              target: { node: 'common:paragraph' },
              search: 'bar :y[b',
              replacement: 'bar y[b',
            },
            {
              action: 'setAttribute',
              target: { node: 'custom:y' },
              key: 'k',
              value: 1,
            },
          ]),
        ),
      ).toMatchObject({ code: 'invalid-result', edit: 0 });
    });

    it('should edit the text inside a node and its attributes together', () => {
      const result = patch('see :x[old] now\n', [
        {
          action: 'replaceText',
          target: { node: 'custom:x' },
          search: 'old',
          replacement: 'new',
        },
        {
          action: 'setAttribute',
          target: { node: 'custom:x' },
          key: 'k',
          value: 1,
        },
      ]);

      expect(result.source).toBe('see :x[new]{ k: 1 } now\n');
    });

    it.for([
      [
        'into a code span inside a node beside it',
        ':y[Run :x[1]b` now] zz\n',
        { action: 'insert', position: 'after', content: ' `cmd' },
      ],
      [
        'into a code span beside it',
        'Run :x[1]b` now zz\n',
        { action: 'insert', position: 'after', content: ' `cmd' },
      ],
      [
        'by splitting emphasis beside it',
        '*a :x[1] b* zz\n',
        { action: 'replace', content: 'q* c *d' },
      ],
    ] as const)(
      'should refuse source that absorbs text %s while a text edit lands elsewhere',
      ([, source, edit]) => {
        expect(
          refusal(() =>
            patch(source, [
              { ...edit, target: { node: 'custom:x' } },
              {
                action: 'replaceText',
                target: { node: 'common:paragraph' },
                search: 'zz',
                replacement: 'yy',
              },
            ]),
          ),
        ).toMatchObject({ code: 'invalid-result' });
      },
    );

    it.for([
      ['source', ' [doc][r]', 'See :x[1] [doc][r] and\n\n[r]: /u\n'],
      [
        'a node',
        select(parse('[doc][r]\n\n[r]: /v\n'), {
          node: 'common:linkReference',
        })[0]!.node,
        'See :x[1][doc][r] and\n\n[r]: /u\n',
      ],
    ] as const)(
      'should insert a reference to a document definition from %s',
      ([, content, expected]) => {
        const result = patch('See :x[1] and\n\n[r]: /u\n', [
          {
            action: 'insert',
            position: 'after',
            target: { node: 'custom:x' },
            content,
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );
  });

  describe('line breaks', () => {
    const crlf = board.replace(/\n/g, '\r\n');

    it.each([
      ['remove a first card', { action: 'remove', target: { ref: 'card-a' } }],
      ['remove a last card', { action: 'remove', target: { ref: 'card-b' } }],
      [
        'remove a row',
        { action: 'remove', target: { node: 'common:tableRow', row: 'Tests' } },
      ],
      [
        'remove the last paragraph',
        {
          action: 'remove',
          target: { node: 'common:paragraph', section: 'Checks' },
        },
      ],
      [
        'insert a last child',
        {
          action: 'insert',
          position: 'last',
          target: { ref: 'lane-doing' },
          content: ':: state:card #card-c\n  New.',
        },
      ],
      [
        'insert a first child',
        {
          action: 'insert',
          position: 'first',
          target: { ref: 'lane-doing' },
          content: 'New.',
        },
      ],
      [
        'insert before a card',
        {
          action: 'insert',
          position: 'before',
          target: { ref: 'card-b' },
          content: 'New.',
        },
      ],
      [
        'insert a last item',
        {
          action: 'insert',
          position: 'last',
          target: { node: 'common:list', section: 'Checks' },
          content: '- Third step',
        },
      ],
      [
        'set a card attribute',
        {
          action: 'setAttribute',
          target: { ref: 'card-b' },
          key: 'status',
          value: 'x',
        },
      ],
      [
        'add a front-matter attribute',
        {
          action: 'setAttribute',
          target: { node: 'state:board' },
          key: 'new',
          value: 1,
        },
      ],
      [
        'delete a front-matter attribute',
        {
          action: 'deleteAttribute',
          target: { node: 'state:board' },
          key: 'tags',
        },
      ],
    ] as const)('should %s in CRLF source as in LF source', (_, edit) => {
      const lf = patch(board, [edit]).source;
      const result = patch(crlf, [edit]).source;

      expect(result).toBe(lf.replace(/\n/g, '\r\n'));
      expect(result).not.toMatch(/\r(?!\n)|(?<!\r)\n/);
    });

    it('should remove a last paragraph without leaving a carriage return', () => {
      const source = 'A.\r\n\r\n:: {a: 1}\r\nB.\r\n';

      const result = patch(source, [
        {
          action: 'remove',
          target: { node: 'common:paragraph', where: { a: 1 } },
        },
      ]);

      expect(result.source).toBe('A.\r\n');
    });
  });

  describe('batch merging', () => {
    it('should remove touching siblings as one run', () => {
      const separately = patch(board, [
        { action: 'remove', target: { ref: 'card-b' } },
        { action: 'remove', target: { ref: 'card-a' } },
      ]);
      const together = patch(board, [
        { action: 'remove', target: { node: 'state:card' } },
      ]);

      expect(separately.source).toBe(together.source);
    });

    it.for([
      ['contained in another', [{ node: 'state:card' }, { ref: 'card-b' }]],
      ['of the same node', [{ ref: 'card-b' }, { ref: 'card-b' }]],
    ] as const)('should refuse a removal %s', ([, targets]) => {
      expect(
        refusal(() =>
          patch(
            board,
            targets.map((target) => ({ action: 'remove' as const, target })),
          ),
        ),
      ).toMatchObject({ code: 'ambiguous', edit: 1 });
    });

    it('should detect an overlap with a splice before the neighbour', () => {
      expect(
        refusal(() =>
          patch(board, [
            { action: 'remove', target: { ref: 'lane-doing' } },
            {
              action: 'setAttribute',
              target: { ref: 'card-a' },
              key: 'x',
              value: 1,
            },
            {
              action: 'setAttribute',
              target: { ref: 'card-b' },
              key: 'x',
              value: 1,
            },
          ]),
        ),
      ).toMatchObject({ code: 'overlap' });
    });

    it('should edit a descendant of a node whose text changes', () => {
      const result = patch(board, [
        {
          action: 'replaceText',
          target: { ref: 'lane-doing' },
          search: 'fixtures',
          replacement: 'FX',
        },
        {
          action: 'setAttribute',
          target: { ref: 'card-b' },
          key: 'x',
          value: 1,
        },
      ]);

      expect(result.source).toBe(
        board
          .replace('#card-b', '{ x: 1 } #card-b')
          .replace('**fixtures**', '**FX**'),
      );
    });

    it('should report the result of a text edit that changes the node type', () => {
      expect(
        refusal(() =>
          patch('Para one.\n', [
            {
              action: 'replaceText',
              target: { node: 'common:paragraph' },
              search: 'Para',
              replacement: '# Para',
            },
          ]),
        ),
      ).toMatchObject({ code: 'invalid-result', edit: 0 });
    });

    it('should report inserted source that swallows the following blocks', () => {
      expect(
        refusal(() =>
          patch('A.\n\nB.\n', [
            {
              action: 'insert',
              position: 'after',
              target: select(parse('A.\n\nB.\n'), {
                node: 'common:paragraph',
              })[0]!,
              content: '```',
            },
          ]),
        ),
      ).toMatchObject({ code: 'invalid-result' });
    });

    it('should collapse the spaces around a removed inline node', () => {
      const source = '- Do :state:task[it]{s: open}#t1 now\n';

      const result = patch(source, [
        { action: 'remove', target: { ref: 't1' } },
      ]);

      expect(result.source).toBe('- Do now\n');
    });
  });

  describe('stale matches', () => {
    const [match] = select(parse(board), { ref: 'card-a' });

    it.each([
      [
        'an attribute changed in place',
        board.replace('status: open', 'status: done'),
      ],
      ['another node at the same extent', board.replace('#card-a', '#card-z')],
      ['a shifted source', board.replace('# Board', '# Board!')],
    ])('should refuse a match after %s', (_, source) => {
      expect(
        refusal(() =>
          patch(source, [
            { action: 'setAttribute', target: match!, key: 'points', value: 5 },
          ]),
        ),
      ).toMatchObject({ code: 'stale', edit: 0 });
    });

    it('should check a match that carries only its extent', () => {
      const { path, range } = match!;

      expect(
        refusal(() =>
          patch(board.replace('# Board', '# Board!'), [
            { action: 'remove', target: { path, range } as never },
          ]),
        ),
      ).toMatchObject({ code: 'stale' });
      expect(
        patch(board, [{ action: 'remove', target: { path, range } as never }])
          .source,
      ).toBe(patch(board, [{ action: 'remove', target: match! }]).source);
    });

    it('should reject a match with neither its node nor its extent', () => {
      expect(() =>
        patch(board, [
          { action: 'remove', target: { path: match!.path } as never },
        ]),
      ).toThrow(TypeError);
    });

    it('should patch through targets selected from a restored document', () => {
      const source = ':: state:task {status: open} #t\n  Do it.\n';
      const [restored] = select(Mdcx.fromJson(parse(source).json()), {
        node: 'state:task',
      });

      const result = patch(source, [
        {
          action: 'setAttribute',
          target: restored!,
          key: 'status',
          value: 'done',
        },
      ]);

      expect(result.source).toBe(
        source.replace('{status: open}', '{status: done}'),
      );
    });
  });

  describe('application content', () => {
    it('should write an application node in its plain source form', () => {
      const [card] = select(parse(board), { ref: 'card-b' });
      const renamed = { ...card!.node, ref: 'card-x' };

      const result = patch(board, [
        {
          action: 'replace',
          target: { ref: 'card-a' },
          content: renamed,
        },
      ]);

      expect(result.source).toBe(
        board.replace(
          /:: state:card \{status: open, points: 3\} #card-a\n[^\n]*/,
          ':: state:card #card-x\n    Review **fixtures** and :[notes]{ seen: true }\\.',
        ),
      );
    });
  });

  describe('edges', () => {
    it('should refuse node content that cannot be written', () => {
      const empty = { type: 'list', children: [] };

      expect(
        refusal(() =>
          patch('A.\n', [
            {
              action: 'insert',
              position: 'after',
              target: { node: 'common:paragraph' },
              content: empty,
            },
          ]),
        ),
      ).toMatchObject({ code: 'unsupported', edit: 0 });
    });

    it.for([
      ['replace', '| a | b |\n| - | - |\n| 1 |  |\n'],
      ['insert', '| a | b |\n| - | - |\n| 1 |  |\n| 1 |  |\n'],
    ] as const)(
      'should %s a row holding an empty cell',
      ([action, expected]) => {
        const source = '| a | b |\n| - | - |\n| 1 |  |\n';
        const [, row] = select(parse(source), { node: 'common:tableRow' });

        const result = patch(source, [
          action === 'replace'
            ? { action, target: row!, content: row!.node }
            : { action, target: row!, position: 'after', content: row!.node },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.for([
      [
        'an empty front-matter value',
        '---\nkind: state\ntype: t\nnote:\n---\n# T\n',
        'note',
        '---\nkind: state\ntype: t\nnote: x\n---\n# T\n',
      ],
      [
        'flow front matter',
        '---\n{kind: state, type: t, a: 1}\n---\n# T\n',
        'b',
        '---\n{kind: state, type: t, a: 1, b: x}\n---\n# T\n',
      ],
    ] as const)(
      'should set an attribute in %s',
      ([, source, key, expected]) => {
        const result = patch(source, [
          {
            action: 'setAttribute',
            target: { node: 'state:t' },
            key,
            value: 'x',
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it.each([
      ['set', { value: 'x' }, ':: {a: x, b: 1}\nPara.\n'],
      ['delete', {}, ':: {b: 1}\nPara.\n'],
    ] as const)(
      'should %s a key written without a value',
      (action, value, expected) => {
        const source = ':: {a, b: 1}\nPara.\n';

        const result = patch(source, [
          {
            action: action === 'set' ? 'setAttribute' : 'deleteAttribute',
            target: { node: 'common:paragraph' },
            key: 'a',
            ...value,
          } as never,
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should add a mapping beside a reference and delete what is absent', () => {
      const source = ':: #r\nPara.\n';

      expect(
        patch(source, [
          { action: 'setAttribute', target: { ref: 'r' }, key: 'k', value: 1 },
        ]).source,
      ).toBe(':: { k: 1 } #r\nPara.\n');
      expect(
        patch(source, [
          { action: 'deleteAttribute', target: { ref: 'r' }, key: 'k' },
        ]).source,
      ).toBe(source);
    });

    it.each([
      ['without annotation', '```js\nx\n```\n', { node: 'common:code' }],
      ['with a reference only', ':: #c\n```js\nx\n```\n', { ref: 'c' }],
    ] as const)(
      'should replace text in a code block %s',
      (_, source, target) => {
        const result = patch(source, [
          { action: 'replaceText', target, search: 'x', replacement: 'y' },
        ]);

        expect(result.source).toBe(source.replace('x\n```', 'y\n```'));
      },
    );

    it('should leave the space before punctuation that follows a removed inline node', () => {
      const result = patch('See :[x]{a: 1}.\n', [
        { action: 'remove', target: { node: 'common:text', where: { a: 1 } } },
      ]);

      expect(result.source).toBe('See .\n');
    });

    it('should verify one parent edited by node and source content together', () => {
      const source = 'A.\n\nB.\n\nC.\n';
      const paragraphs = select(parse(source), { node: 'common:paragraph' });
      const [x] = select(parse('X.\n'), { node: 'common:paragraph' });

      expect(
        patch(source, [
          {
            action: 'insert',
            position: 'after',
            target: paragraphs[0]!,
            content: x!.node,
          },
          {
            action: 'insert',
            position: 'after',
            target: paragraphs[2]!,
            content: 'Y.',
          },
        ]).source,
      ).toBe('A.\n\nX\\.\n\nB.\n\nC.\n\nY.\n');
      expect(
        patch(source, [
          {
            action: 'insert',
            position: 'after',
            target: paragraphs[0]!,
            content: 'Y.',
          },
          { action: 'remove', target: paragraphs[2]! },
        ]).source,
      ).toBe('A.\n\nY.\n\nB.\n');
      expect(
        patch(source, [
          { action: 'remove', target: paragraphs[0]! },
          { action: 'remove', target: paragraphs[2]! },
        ]).source,
      ).toBe('B.\n');
    });
  });

  describe('source forms', () => {
    it('should edit front matter written with bare CR line breaks', () => {
      const source = '---\ra: 1\rb: 2\r---\rx\r';
      const [root] = select(parse(source), {});

      const result = patch(source, [
        { action: 'deleteAttribute', target: root!, key: 'b' },
        { action: 'setAttribute', target: root!, key: 'c', value: 3 },
      ]);

      expect(result.source).toBe('---\ra: 1\rc: 3\r---\rx\r');
    });

    it.for([
      [
        'node content',
        {
          type: 'tableRow',
          children: [
            { type: 'tableCell', children: [{ type: 'text', value: 'c' }] },
          ],
        },
      ],
      ['source text', '| c |'],
    ] as const)(
      'should prefix a row written as %s inside a blockquote',
      ([, content]) => {
        const source = '> | a |\n> | - |\n> | b |\n';
        const [, row] = select(parse(source), { node: 'common:tableRow' });

        const result = patch(source, [
          { action: 'insert', target: row!, position: 'after', content },
        ]);

        expect(result.source).toBe('> | a |\n> | - |\n> | b |\n> | c |\n');
      },
    );

    it.for([
      ['a fenced block', '```js\njs\n```\n', '```js\nts\n```\n'],
      [
        'an annotated block',
        ':: {a: 1}\n~~~js\njs\n~~~\n',
        ':: {a: 1}\n~~~js\nts\n~~~\n',
      ],
      ['an unclosed block', '```js\njs', '```js\nts'],
      ['an indented block', '    js\n', '    ts\n'],
    ] as const)(
      'should replace text in the value of %s only',
      ([, source, expected]) => {
        const result = patch(source, [
          {
            action: 'replaceText',
            target: { node: 'common:code' },
            search: 'js',
            replacement: 'ts',
          },
        ]);

        expect(result.source).toBe(expected);
      },
    );

    it('should refuse to replace the language tag of a code block', () => {
      expect(
        refusal(() =>
          patch('```js\nconst a;\n```\n', [
            {
              action: 'replaceText',
              target: { node: 'common:code' },
              search: 'js',
              replacement: 'ts',
            },
          ]),
        ),
      ).toMatchObject({ code: 'no-match', edit: 0 });
    });

    it.for([
      [
        'a bracket inside inline code',
        'Use `a]` here.\n',
        'Use :[`a]`]{ x: 1 } here.\n',
      ],
      [
        'an unclosed backtick before a bracket',
        'Use ``a` [b] c``.\n',
        'Use :[``a` [b] c``]{ x: 1 }.\n',
      ],
    ] as const)('should annotate %s', ([, source, expected]) => {
      const result = patch(source, [
        {
          action: 'setAttribute',
          target: { node: 'common:inlineCode' },
          key: 'x',
          value: 1,
        },
      ]);

      expect(result.source).toBe(expected);
    });

    it('should refuse an unmatched backtick that leaves a bracket open', () => {
      const source = 'Say `a [b.\n';
      const [text] = select(parse(source), { node: 'common:text' });

      expect(
        refusal(() =>
          patch(source, [
            { action: 'setAttribute', target: text!, key: 'x', value: 1 },
          ]),
        ),
      ).toMatchObject({ code: 'unsupported', edit: 0 });
    });

    it('should annotate a source without any line break', () => {
      const result = patch('A.', [
        {
          action: 'setAttribute',
          target: { node: 'common:paragraph' },
          key: 'a',
          value: 1,
        },
      ]);

      expect(result.source).toBe(':: { a: 1 }\nA.');
    });

    it('should insert source text forming several inline nodes', () => {
      const result = patch('A **b** c.\n', [
        {
          action: 'insert',
          target: { node: 'common:strong' },
          position: 'after',
          content: ' and *more*',
        },
      ]);

      expect(result.source).toBe('A **b** and *more* c.\n');
    });

    it('should replace text within a text node', () => {
      const result = patch('Say hi.\n', [
        {
          action: 'replaceText',
          target: { node: 'common:text' },
          search: 'hi',
          replacement: 'yo',
        },
      ]);

      expect(result.source).toBe('Say yo.\n');
    });

    it('should pass on an invalid target query', () => {
      expect(() =>
        patch('A.\n', [
          { action: 'remove', target: { node: 'nocolon' } as never },
        ]),
      ).toThrow(new TypeError('Invalid "node" in a node query.'));
    });

    it('should refuse to remove the only node of inline content', () => {
      expect(
        refusal(() =>
          patch('Para.\n', [
            { action: 'remove', target: { node: 'common:text' } },
          ]),
        ),
      ).toMatchObject({ code: 'unsupported', edit: 0 });
    });
  });

  describe('a block interrupting a paragraph', () => {
    const paragraph = {
      type: 'paragraph',
      children: [{ type: 'text', value: 'n' }],
    };
    const list: NodeQuery = { node: 'common:list' };

    it.each<{
      place: string;
      source: string;
      target: NodeQuery;
      expected: string;
    }>([
      {
        place: 'the root',
        source: 'a\nz\n- c\n',
        target: list,
        expected: 'a\nz\n\nn\n\n- c\n',
      },
      {
        place: 'a blockquote',
        source: '> a\n> z\n> - c\n',
        target: list,
        expected: '> a\n> z\n>\n> n\n>\n> - c\n',
      },
      {
        place: 'a list item',
        source: '- a\n  z\n  - c\n',
        target: { ...list, within: { node: 'common:listItem' } },
        expected: '- a\n  z\n\n  n\n\n  - c\n',
      },
    ])(
      'should keep a block inserted before it out of the paragraph in $place',
      ({ source, target, expected }) => {
        const result = patch(source, [
          { action: 'insert', target, position: 'before', content: paragraph },
        ]);

        expect(result.source).toEqual(expected);
      },
    );
  });

  describe('text inserted into a list', () => {
    it.each<{ place: string; target: NodeQuery; position: 'after' | 'last' }>([
      {
        place: 'beside an item',
        target: { node: 'common:listItem' },
        position: 'after',
      },
      {
        place: 'as its last item',
        target: { node: 'common:list' },
        position: 'last',
      },
    ])(
      'should refuse text that is not an item $place, naming the item form',
      ({ target, position }) => {
        const error = refusal(() =>
          patch('- a\n- c\n', [
            { action: 'insert', target, position, content: 'x' },
          ]),
        );

        expect(error).toMatchObject({
          code: 'invalid-result',
          message: expect.stringContaining('`- x`'),
        });
      },
    );
  });
});
