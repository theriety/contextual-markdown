import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { patch } from '#patch';
import { PatchError } from '#patcher/errors';
import { select } from '#select';

import type { NodeMatch } from '#selector/types';

// --- TYPES --- //

/**
 * finds the nth node of a type in document order, optionally only among
 * leaves holding exactly a value
 */
type Pick = (type: string, index?: number, value?: string) => NodeMatch;

/**
 * a batch found by an earlier review, with the source or error code it must
 * give; every case here failed on at least one earlier build of patch
 */
interface Case {
  name: string;
  source: string;
  edits: (pick: Pick) => Parameters<typeof patch>[1];
  options?: Parameters<typeof patch>[2];
  expected: { source: string } | { code: PatchError['code'] };
}

// --- HELPERS --- //

/**
 * indexes a source's nodes so a case can name its targets
 * @param source source to pick from
 * @returns a lookup of the nth node of a type in document order
 */
function picker(source: string): Pick {
  const matches = select(parse(source), {});

  return (type, index = 0, value = undefined) => {
    const match = matches.filter(
      ({ node }) =>
        node.type === type &&
        (value === undefined || ('value' in node && node.value === value)),
    )[index];

    if (match === undefined) {
      throw new Error(`The source has no ${type} at ${index}.`);
    }

    return match;
  };
}

/**
 * patches a case's source, returning the patched source or the error code
 * @param testCase case to run
 * @returns the outcome in the shape of the case's expectation
 */
function outcome(testCase: Case): { source: string } | { code: string } {
  try {
    return {
      source: patch(
        testCase.source,
        testCase.edits(picker(testCase.source)),
        testCase.options,
      ).source,
    };
  } catch (error) {
    if (error instanceof PatchError) {
      return { code: error.code };
    }

    throw error;
  }
}

// --- TEST SUITES --- //

describe('fn:patch', () => {
  describe('earlier review rounds', () => {
    it.each<Case>([
      {
        name: 'item first paragraph before code',
        source: '- item:\n\n  ```\n  x\n  ```\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- ```\n  x\n  ```\n' },
      },
      {
        name: 'list after itself',
        source: '- a\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('list'),
            position: 'after',
            content: pick('list').node,
          },
        ],
        expected: { source: '- a\n\n+ a\n' },
      },
      {
        name: 'ordered after itself',
        source: '1. a\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('list'),
            position: 'after',
            content: pick('list').node,
          },
        ],
        expected: { source: '1. a\n\n1) a\n' },
      },
      {
        name: 'replace + list with itself after - list',
        source: '- a\n\n+ b\n',
        edits: (pick) => [
          {
            action: 'replace',
            target: pick('list', 1),
            content: pick('list', 1).node,
          },
        ],
        expected: { source: '- a\n\n+ b\n' },
      },
      {
        name: 'space self',
        source: 'word *b* *c*\n',
        edits: (pick) => [
          {
            action: 'replace',
            target: pick('text', 0, ' '),
            content: pick('text', 0, ' ').node,
          },
        ],
        expected: { source: 'word *b* *c*\n' },
      },
      {
        name: 'rm-item',
        source: '- a\n  *b*\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: { node: 'common:emphasis' } },
          {
            action: 'insert',
            target: pick('listItem'),
            position: 'after',
            content: '- x',
          },
        ],
        expected: { source: '- a\n- x\n- c\n' },
      },
      {
        name: 'only code in item then indented code',
        source: '- ```\n  x\n  ```\n\n    ind\n',
        edits: (pick) => [{ action: 'remove', target: pick('code') }],
        expected: { source: '-   ind\n' },
      },
      {
        name: 'emphasis after itself',
        source: 'word *b* c\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: pick('emphasis').node,
          },
        ],
        expected: { source: 'word *b*_b_ c\n' },
      },
      {
        name: 'emphasis before itself',
        source: 'word *b* c\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'before',
            content: pick('emphasis').node,
          },
        ],
        expected: { source: 'word _b_*b* c\n' },
      },
      {
        name: 'strong after itself',
        source: 'a **b** c\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('strong'),
            position: 'after',
            content: pick('strong').node,
          },
        ],
        expected: { source: 'a **b**__b__ c\n' },
      },
      {
        name: 'span text replaceText',
        source: 'Review and :[notes]{seen: true}.\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text', 0, 'notes'),
            search: 'notes',
            replacement: 'zz',
          },
        ],
        expected: { source: 'Review and :[zz]{seen: true}.\n' },
      },
      {
        name: 'span text replaceText ref',
        source: 'Review :[notes]#n1 x\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text', 0, 'notes'),
            search: 'notes',
            replacement: 'zz',
          },
        ],
        expected: { source: 'Review :[zz]#n1 x\n' },
      },
      {
        name: 'annotated code',
        source: '- item:\n\n  :: { k: 1 }\n  ```js\n  x\n  ```\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- :: { k: 1 }\n  ```js\n  x\n  ```\n' },
      },
      {
        name: 'tight item',
        source: '- a\n  - b\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- - b\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('nodes replaced with themselves', () => {
    it.each<Case>([
      {
        name: 'replace space text with itself in heading',
        source: '# R :x[1] :x[2] ##\n',
        edits: (pick) => [
          {
            action: 'replace',
            target: pick('text', 0, ' '),
            content: pick('text', 0, ' ').node,
          },
        ],
        expected: { source: '# R :x[1] :x[2] ##\n' },
      },
      {
        name: 'replace space text with itself in paragraph',
        source: 'lead :x[1] :x[2] mid\n',
        edits: (pick) => [
          {
            action: 'replace',
            target: pick('text', 0, ' '),
            content: pick('text', 0, ' ').node,
          },
        ],
        expected: { source: 'lead :x[1] :x[2] mid\n' },
      },
      {
        name: 'replace space between code spans',
        source: 'z *a `b` `c`* d\n',
        edits: (pick) => [
          {
            action: 'replace',
            target: pick('text', 0, ' '),
            content: pick('text', 0, ' ').node,
          },
        ],
        expected: { source: 'z *a `b` `c`* d\n' },
      },
      {
        name: 'remove quote paragraph',
        source: '> quote line\n> *alone*\n> more\n\n> last\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '>\n\n> last\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('inline removal', () => {
    it.each<Case>([
      {
        name: 'inline alone on a middle line of a paragraph',
        source: 'a\n*b*\nc\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: 'a\nc\n' },
      },
      {
        name: 'same in a blockquote',
        source: '> a\n> *b*\n> c\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: '> a\n> c\n' },
      },
      {
        name: 'same in a list item',
        source: '- a\n  *b*\n  c\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: '- a\n  c\n' },
      },
      {
        name: 'inline alone on the last line (blockquote)',
        source: '> a\n> *b*\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: '> a\n' },
      },
      {
        name: 'inline alone on the first line (list item)',
        source: '- *b*\n  c\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: '- c\n' },
      },
      {
        name: 'remove last inline + insert source after it',
        source: 'a *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: '*x*',
          },
        ],
        expected: { source: 'a *x*\n' },
      },
      {
        name: 'remove first inline + insert source before it',
        source: '*b* rest\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'before',
            content: '*x*',
          },
        ],
        expected: { source: '*x* rest\n' },
      },
      {
        name: 'remove first inline + insert source before following text',
        source: '*b* rest\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('text', 1),
            position: 'before',
            content: '*x*',
          },
        ],
        expected: { source: '*x* rest\n' },
      },
      {
        name: 'remove last inline + insert source after preceding text',
        source: 'a *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('text'),
            position: 'after',
            content: '*x*',
          },
        ],
        expected: { source: 'a *x*\n' },
      },
      {
        name: 'remove middle inline + insert source after it',
        source: 'a *b* c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: '*x*',
          },
        ],
        expected: { source: 'a *x* c\n' },
      },
      {
        name: 'remove last inline + insert node after it',
        source: 'a *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: {
              type: 'emphasis',
              children: [{ type: 'text', value: 'x' }],
            },
          },
        ],
        expected: { source: 'a *x*\n' },
      },
      {
        name: 'remove last inline + replaceText in preceding text',
        source: 'aa bb *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: 'bb ',
            replacement: 'cc ',
          },
        ],
        expected: { source: 'aa cc\n' },
      },
      {
        name: 'nested removal: paragraph and an inline in it',
        source: 'p\n\na *b* c\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph', 1) },
          { action: 'remove', target: pick('emphasis') },
        ],
        expected: { code: 'overlap' },
      },
      {
        name: 'nested removal: list item and its paragraph',
        source: '- a\n- b\n',
        edits: (pick) => [
          { action: 'remove', target: pick('listItem') },
          { action: 'remove', target: pick('paragraph') },
        ],
        expected: { code: 'overlap' },
      },
      {
        name: 'nested removal: blockquote and an inline in it',
        source: 'p\n\n> a *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('blockquote') },
          { action: 'remove', target: pick('emphasis') },
        ],
        expected: { code: 'overlap' },
      },
      {
        name: 'three removals chained, block end',
        source: 'a *b* *c* *d*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          { action: 'remove', target: pick('emphasis', 2) },
        ],
        expected: { source: 'a\n' },
      },
      {
        name: 'removals of first two inlines',
        source: '*b* *c* d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
        ],
        expected: { source: 'd\n' },
      },
      {
        name: 'two removals at end of table cell',
        source: '| h | i |\n| - | - |\n| a *b* *c* | d |\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
        ],
        expected: { source: '| h | i |\n| - | - |\n| a | d |\n' },
      },
      {
        name: 'two removals before ATX closing sequence',
        source: '## a *b* *c* ##\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
        ],
        expected: { source: '## a ##\n' },
      },
      {
        name: 'two removals before a backslash hard break',
        source: 'a *b* *c*\\\nd\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
        ],
        expected: { source: 'a\\\nd\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('code blocks', () => {
    it.each<Case>([
      {
        name: 'remove inline alone on last line of a tight item',
        source: '- a\n  *b*\n- c\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: '- a\n- c\n' },
      },
      {
        name: 'same, ordered list',
        source: '1. a\n   *b*\n2. c\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: '1. a\n2. c\n' },
      },
      {
        name: 'same, nested tight list',
        source: '- x\n  - a\n    *b*\n  - c\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: '- x\n  - a\n  - c\n' },
      },
      {
        name: 'annotated fence at root, multi-line',
        source: ':: { k: 3 }\n```js\nannotated line\n```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'annotated',
            replacement: 'x\ny',
          },
        ],
        expected: { source: ':: { k: 3 }\n```js\nx\ny line\n```\n' },
      },
      {
        name: 'unclosed fence, last line looks like a shorter fence',
        source: '````\nfoo\n```',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '```',
            replacement: 'x',
          },
        ],
        expected: { source: '````\nfoo\nx' },
      },
      {
        name: 'CRLF annotated fence',
        source: ':: { k: 3 }\r\n```js\r\nann line\r\n```\r\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'ann',
            replacement: 'x\ny',
          },
        ],
        expected: { source: ':: { k: 3 }\r\n```js\r\nx\r\ny line\r\n```\r\n' },
      },
      {
        name: 'code edited through root target, annotated',
        source: ':: { k: 3 }\n```js\nann line\n```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('root'),
            search: 'ann line',
            replacement: 'x\ny',
          },
        ],
        expected: { source: ':: { k: 3 }\n```js\nx\ny\n```\n' },
      },
      {
        name: 'list item code, two multi-line edits',
        source: '- ```\n  a\n  b\n  c\n  d\n  ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'a\n  b',
            replacement: 'x',
          },
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'c\n  d',
            replacement: 'y\nz',
          },
        ],
        expected: { source: '- ```\n  x\n  y\n  z\n  ```\n' },
      },
      {
        name: 'blockquote code, search across blank prefix line',
        source: '> ```\n> a\n>\n> b\n> ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'a\n>\n> b',
            replacement: 'x',
          },
        ],
        expected: { source: '> ```\n> x\n> ```\n' },
      },
      {
        name: 'list code, blank line without indent inside',
        source: '- ```\n  a\n\n  b\n  ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'a\n\n  b',
            replacement: 'x',
          },
        ],
        expected: { source: '- ```\n  x\n  ```\n' },
      },
      {
        name: 'CRLF list code multi-line',
        source: '- ```\r\n  a\r\n  b\r\n  ```\r\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'a\r\n  b',
            replacement: 'x',
          },
        ],
        expected: { source: '- ```\r\n  x\r\n  ```\r\n' },
      },
      {
        name: 'indented code with tab after 2 spaces',
        source: 'p\n\n  \tfoo\n  \tbar\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'foo\n  \tbar',
            replacement: 'x',
          },
        ],
        expected: { source: 'p\n\n  \tx\n' },
      },
      {
        name: 'search starting in the prefix of a line',
        source: '- ```\n  a\n  b\n  ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '\n  b',
            replacement: '',
          },
        ],
        expected: { source: '- ```\n  a\n  ```\n' },
      },
      {
        name: 'NUL in a code line, edit before it',
        source: '```\na\0b\n```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'a',
            replacement: 'x',
          },
        ],
        expected: { source: '```\nx\0b\n```\n' },
      },
      {
        name: 'value line with fewer prefix spaces (fence indented 2)',
        source: '  ```\n a\n  b\n  ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'a\n  b',
            replacement: 'x',
          },
        ],
        expected: { source: '  ```\n x\n  ```\n' },
      },
      {
        name: 'list-marker fence, search backtick in value',
        source: '- ```\n  a`b\n  ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '`',
            replacement: "'",
          },
        ],
        expected: { source: "- ```\n  a'b\n  ```\n" },
      },
      {
        name: 'list-marker ~~~ fence, search tilde in value',
        source: '- ~~~sh\n  cd ~/x\n  ~~~\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '~',
            replacement: '$HOME',
          },
        ],
        expected: { source: '- ~~~sh\n  cd $HOME/x\n  ~~~\n' },
      },
      {
        name: 'ordered-marker fence, search backticks',
        source: '1. ```\n   a``b\n   ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '``',
            replacement: '"',
          },
        ],
        expected: { source: '1. ```\n   a"b\n   ```\n' },
      },
      {
        name: 'list-marker fence, search the fence string',
        source: '- ```\n  a\n  ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '```',
            replacement: 'x',
          },
        ],
        expected: { code: 'no-match' },
      },
      {
        name: 'unclosed at EOF, last line over-indented fence (content)',
        source: '````\nfoo\n    ````',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '````',
            replacement: 'x',
          },
        ],
        expected: { source: '````\nfoo\n    x' },
      },
      {
        name: 'backtick fence closed by tildes is content',
        source: '```\nfoo\n~~~',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '~~~',
            replacement: 'x',
          },
        ],
        expected: { source: '```\nfoo\nx' },
      },
      {
        name: 'fence in list item nested in blockquote, marker line',
        source: '> - ```\n>   a`b\n>   ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '`',
            replacement: "'",
          },
        ],
        expected: { source: "> - ```\n>   a'b\n>   ```\n" },
      },
      {
        name: 'annotated fence in list item',
        source: '- item:\n\n  :: { k: 1 }\n  ```js\n  item line\n  ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'item line',
            replacement: 'x\ny',
          },
        ],
        expected: {
          source: '- item:\n\n  :: { k: 1 }\n  ```js\n  x\n  y\n  ```\n',
        },
      },
      {
        name: 'annotated fence in blockquote',
        source: '> :: { k: 2 }\n> ```js\n> q line\n> ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'q line',
            replacement: 'x\ny',
          },
        ],
        expected: { source: '> :: { k: 2 }\n> ```js\n> x\n> y\n> ```\n' },
      },
      {
        name: 'code in list item, multi-line search across prefix',
        source: '- ```\n  a\n  b\n  ```\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'a\n  b',
            replacement: 'x',
          },
        ],
        expected: { source: '- ```\n  x\n  ```\n' },
      },
      {
        name: 'indented code at root, multi-line search',
        source: 'p\n\n    a\n    b\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'a\n    b',
            replacement: 'x',
          },
        ],
        expected: { source: 'p\n\n    x\n' },
      },
      {
        name: 'unclosed in blockquote, last line "> ````" content',
        source: '> ````\n> > ````',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('code'),
            search: '> ````',
            replacement: 'x',
          },
        ],
        expected: { source: '> ````\n> x' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('edits on state documents', () => {
    it.each<Case>([
      {
        name: 'state badge: remove + insert a new badge after it',
        source: '## LIB03 :x[open]\n',
        edits: (pick) => [
          { action: 'remove', target: pick('x') },
          {
            action: 'insert',
            target: pick('x'),
            position: 'after',
            content: ':x[done]',
          },
        ],
        expected: { source: '## LIB03 :x[done]\n' },
      },
      {
        name: 'remove three trailing badges of a heading',
        source: '## LIB03 :x[1] :x[2] :x[3]\n',
        edits: (pick) => [
          { action: 'remove', target: pick('x') },
          { action: 'remove', target: pick('x', 1) },
          { action: 'remove', target: pick('x', 2) },
        ],
        expected: { source: '## LIB03\n' },
      },
      {
        name: 'remove two trailing badges of a heading',
        source: '## LIB03 :x[1] :x[2]\n',
        edits: (pick) => [
          { action: 'remove', target: pick('x') },
          { action: 'remove', target: pick('x', 1) },
        ],
        expected: { source: '## LIB03\n' },
      },
      {
        name: 'tight task list, badge alone on the continuation line',
        source: '- task\n  :x[open]\n- next\n',
        edits: (pick) => [{ action: 'remove', target: pick('x') }],
        expected: { source: '- task\n- next\n' },
      },
      {
        name: 'two removals at the end of an emphasis',
        source: 'z *a `b` `c`* d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('inlineCode') },
          { action: 'remove', target: pick('inlineCode', 1) },
        ],
        expected: { source: 'z *a* d\n' },
      },
      {
        name: 'two removals at the end of a link',
        source: 'z [a `b` `c`](u) d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('inlineCode') },
          { action: 'remove', target: pick('inlineCode', 1) },
        ],
        expected: { source: 'z [a](u) d\n' },
      },
      {
        name: 'remove four alternating badges (two joins)',
        source: 'a :x[1] :x[2] b :x[3] :x[4]\n',
        edits: (pick) => [
          { action: 'remove', target: pick('x') },
          { action: 'remove', target: pick('x', 1) },
          { action: 'remove', target: pick('x', 2) },
          { action: 'remove', target: pick('x', 3) },
        ],
        expected: { source: 'a b\n' },
      },
      {
        name: 'remove badge + replaceText word before it (search with space)',
        source: '## Task one :x[1]\n',
        edits: (pick) => [
          { action: 'remove', target: pick('x') },
          {
            action: 'replaceText',
            target: pick('heading'),
            search: 'one ',
            replacement: 'two ',
          },
        ],
        expected: { source: '## Task two\n' },
      },
      {
        name: 'S-b r5 repro: insert backtick after x + text edit',
        source: 'Run :x[1]b` now zz\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('x'),
            position: 'after',
            content: ' `cmd',
          },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: 'zz',
            replacement: 'yy',
          },
        ],
        expected: { code: 'invalid-result' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('own-line inline removal', () => {
    it.each<Case>([
      {
        name: 'remove last-line inline + insert paragraph after its paragraph',
        source: 'a\n*b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n\nn\n\nq\n' },
      },
      {
        name: 'same, insert source after',
        source: 'a\n*b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: 'n',
          },
        ],
        expected: { source: 'a\n\nn\n\nq\n' },
      },
      {
        name: 'remove last-line inline + remove following paragraph',
        source: 'a\n*b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('paragraph', 1) },
        ],
        expected: { source: 'a\n' },
      },
      {
        name: 'remove last-line inline in item + insert item after',
        source: '- a\n  *b*\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('listItem'),
            position: 'after',
            content: {
              type: 'listItem',
              children: [
                { type: 'paragraph', children: [{ type: 'text', value: 'x' }] },
              ],
            },
          },
        ],
        expected: { source: '- a\n- x\n- c\n' },
      },
      {
        name: 'remove last-line inline in item + remove next item',
        source: '- a\n  *b*\n- c\n- d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('listItem', 1) },
        ],
        expected: { source: '- a\n- d\n' },
      },
      {
        name: 'remove last-line inline in last item + insert after the list',
        source: '- a\n  *b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('list'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: '- a\n\nn\n\nq\n' },
      },
      {
        name: 'remove last-line inline in quote + insert paragraph last in quote',
        source: '> a\n> *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('blockquote'),
            position: 'last',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: '> a\n>\n> n\n' },
      },
      {
        name: 'remove last-line inline + replace its paragraph sibling after',
        source: 'a\n*b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replace',
            target: pick('paragraph', 1),
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'r' }],
            },
          },
        ],
        expected: { source: 'a\n\nr\n' },
      },
      {
        name: 'remove last-line inline at doc end without newline + insert after paragraph',
        source: 'a\n*b*',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n\nn' },
      },
      {
        name: 'item: first-line inline and next-line inline both alone',
        source: '- *b*\n  *c*\n  d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
        ],
        expected: { source: '- d\n' },
      },
      {
        name: 'two consecutive alone lines in a paragraph',
        source: 'a\n*b*\n*c*\nd\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
        ],
        expected: { source: 'a\nd\n' },
      },
      {
        name: 'item first line alone + replaceText on next line',
        source: '- *b*\n  c d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: 'c d',
            replacement: 'e',
          },
        ],
        expected: { source: '- e\n' },
      },
      {
        name: 'setext heading, inline alone on last content line',
        source: 'a\n*b*\n===\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: 'a\n===\n' },
      },
      {
        name: 'setext heading, inline alone on first content line',
        source: '*b*\na\n===\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: 'a\n===\n' },
      },
      {
        name: 'annotated paragraph, inline alone on first line',
        source: ':: { k: 1 }\n*b*\nc\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: ':: { k: 1 }\nc\n' },
      },
      {
        name: 'CRLF alone middle line',
        source: 'a\r\n*b*\r\nc\r\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: 'a\r\nc\r\n' },
      },
      {
        name: 'blockquote first line alone, nested list in quote',
        source: '> - *b*\n>   c\n',
        edits: (pick) => [{ action: 'remove', target: pick('emphasis') }],
        expected: { source: '> - c\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('merged removals beside other edits', () => {
    it.each<Case>([
      {
        name: 'remove two neighbours + insert after the first',
        source: 'a *b* *c* d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: '*x*',
          },
        ],
        expected: { source: 'a *x* d\n' },
      },
      {
        name: 'remove two neighbours + insert before the second',
        source: 'a *b* *c* d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('emphasis', 1),
            position: 'before',
            content: '*x*',
          },
        ],
        expected: { source: 'a *x* d\n' },
      },
      {
        name: 'remove two trailing neighbours + insert after the last',
        source: '## a *b* *c*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('emphasis', 1),
            position: 'after',
            content: '*x*',
          },
        ],
        expected: { source: '## a *x*\n' },
      },
      {
        name: 'remove two leading + insert before first',
        source: '*b* *c* d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'before',
            content: '*x*',
          },
        ],
        expected: { source: '*x* d\n' },
      },
      {
        name: 'merged trailing run + replaceText word before (search with space)',
        source: '## Task one *b* *c*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'replaceText',
            target: pick('heading'),
            search: 'one ',
            replacement: 'two ',
          },
        ],
        expected: { source: '## Task two\n' },
      },
      {
        name: 'merged leading run + replaceText word after (search with space)',
        source: '*b* *c* one two\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: ' one',
            replacement: ' uno',
          },
        ],
        expected: { source: 'uno two\n' },
      },
      {
        name: 'trailing removal + replaceText of preceding word that ends with escaped space-like',
        source: 'aa bb *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: 'bb ',
            replacement: String.raw`cc\ `,
          },
        ],
        expected: { source: 'aa cc\\\n' },
      },
      {
        name: 'trailing removal + replace previous inline with source ending in spaces',
        source: 'a *c* *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis', 1) },
          { action: 'replace', target: pick('emphasis'), content: '*d*' },
        ],
        expected: { source: 'a *d*\n' },
      },
      {
        name: 'removals in emphasis and outside it separated by spaces',
        source: '*a `b`* `c` d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('inlineCode') },
          { action: 'remove', target: pick('inlineCode', 1) },
        ],
        expected: { source: '*a* d\n' },
      },
      {
        name: 'removals separated by a tab',
        source: 'a *b*\t*c*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
        ],
        expected: { source: 'a\n' },
      },
      {
        name: 'trailing removal + insert into emphasis last',
        source: 'a *e* *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'last',
            content: 'z',
          },
        ],
        expected: { source: 'a *ez*\n' },
      },
      {
        name: 'middle removal + replaceText keeps requested double space',
        source: 'a *b* c d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: ' c',
            replacement: '  C',
          },
        ],
        expected: { source: 'a   C d\n' },
      },
      {
        name: 'trailing removal + replaceText word to spaces',
        source: 'aa bb *b*\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: 'bb ',
            replacement: ' ',
          },
        ],
        expected: { source: 'aa\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('insertions beside an own-line inline removal', () => {
    it.each<Case>([
      {
        name: 'trailing spaces on the removed line + insert after paragraph',
        source: 'a\n*b* \n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n\nn\n\nq\n' },
      },
      {
        name: 'root: remove own-line inline + insert paragraph before an interrupting list',
        source: 'a\n*b*\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('list'),
            position: 'before',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n\nn\n\n- c\n' },
      },
      {
        name: 'root: same before an ATX heading',
        source: 'a\n*b*\n# h\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('heading'),
            position: 'before',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n\nn\n\n# h\n' },
      },
      {
        name: 'root: same before a blockquote',
        source: 'a\n*b*\n> q\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('blockquote'),
            position: 'before',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n\nn\n\n> q\n' },
      },
      {
        name: 'root: same before fenced code',
        source: 'a\n*b*\n```\nx\n```\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('code'),
            position: 'before',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n\nn\n\n```\nx\n```\n' },
      },
      {
        name: 'item: remove own-line inline + insert item before next item',
        source: '- a\n  *b*\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('listItem', 1),
            position: 'before',
            content: {
              type: 'listItem',
              spread: false,
              children: [
                { type: 'paragraph', children: [{ type: 'text', value: 'x' }] },
              ],
            },
          },
        ],
        expected: { source: '- a\n- x\n- c\n' },
      },
      {
        name: 'item: insert item before next item, source content',
        source: '- a\n  *b*\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('listItem', 1),
            position: 'before',
            content: '- x',
          },
        ],
        expected: { source: '- a\n- x\n- c\n' },
      },
      {
        name: 'quote item: remove own-line inline + insert item before next item',
        source: '> - a\n>   *b*\n> - c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('listItem', 1),
            position: 'before',
            content: {
              type: 'listItem',
              spread: false,
              children: [
                { type: 'paragraph', children: [{ type: 'text', value: 'x' }] },
              ],
            },
          },
        ],
        expected: { source: '> - a\n> - x\n> - c\n' },
      },
      {
        name: 'item: replace next item (non-zero splice at splice end)',
        source: '- a\n  *b*\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replace',
            target: pick('listItem', 1),
            content: {
              type: 'listItem',
              spread: false,
              children: [
                { type: 'paragraph', children: [{ type: 'text', value: 'x' }] },
              ],
            },
          },
        ],
        expected: { source: '- a\n- x\n' },
      },
      {
        name: 'CRLF + insert after paragraph',
        source: 'a\r\n*b*\r\n\r\nq\r\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\r\n\r\nn\r\n\r\nq\r\n' },
      },
      {
        name: 'bare CR + insert after paragraph',
        source: 'a\r*b*\r\rq\r',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\r\rn\r\rq\r' },
      },
      {
        name: 'two own-line inlines merged + insert after paragraph',
        source: 'a\n*b*\n*c*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n\nn\n\nq\n' },
      },
      {
        name: 'nested quote list: insert after outer blockquote',
        source: '> - a\n>   *b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('blockquote'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: '> - a\n\nn\n\nq\n' },
      },
      {
        name: 'previous line ends in a backslash break + insert after',
        source: 'a\\\nc\n*b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\\\nc\n\nn\n\nq\n' },
      },
      {
        name: 'annotated paragraph, own-line last inline + insert after',
        source: ':: { k: 1 }\na\n*b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: ':: { k: 1 }\na\n\nn\n\nq\n' },
      },
      {
        name: 'own-line inline + insert paragraph after its list item (loose list)',
        source: '- a\n  *b*\n\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('listItem'),
            position: 'after',
            content: {
              type: 'listItem',
              spread: false,
              children: [
                { type: 'paragraph', children: [{ type: 'text', value: 'x' }] },
              ],
            },
          },
        ],
        expected: { source: '- a\n\n- x\n\n- c\n' },
      },
      {
        name: 'setext heading: own-line inline + insert after heading',
        source: 'a\n*b*\n===\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('heading'),
            position: 'after',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: 'a\n===\n\nn\n' },
      },
      {
        name: 'item: insert first into the next item',
        source: '- a\n  *b*\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'insert',
            target: pick('listItem', 1),
            position: 'first',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'x' }],
            },
          },
        ],
        expected: { source: '- a\n- x\n\n  c\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('insertions beside a merged inline removal', () => {
    it.each<Case>([
      {
        name: 'remove b,c,e; insert after c (inner)',
        source: 'a *b* *c* *e* d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          { action: 'remove', target: pick('emphasis', 2) },
          {
            action: 'insert',
            target: pick('emphasis', 1),
            position: 'after',
            content: {
              type: 'emphasis',
              children: [{ type: 'text', value: 'x' }],
            },
          },
        ],
        expected: { source: 'a *x* d\n' },
      },
      {
        name: 'remove b,c on consecutive lines; insert after b',
        source: 'a\n*b*\n*c*\nd\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: {
              type: 'emphasis',
              children: [{ type: 'text', value: 'x' }],
            },
          },
        ],
        expected: { source: 'a\n*x*\nd\n' },
      },
      {
        name: 'merged removal at item first line + insert after first',
        source: '- *b* *c*\n  d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: {
              type: 'emphasis',
              children: [{ type: 'text', value: 'x' }],
            },
          },
        ],
        expected: { source: '- *x*\n  d\n' },
      },
      {
        name: 'remove b,c; insert before b AND after c',
        source: 'a *b* *c* d\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          { action: 'remove', target: pick('emphasis', 1) },
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'before',
            content: {
              type: 'emphasis',
              children: [{ type: 'text', value: 'x' }],
            },
          },
          {
            action: 'insert',
            target: pick('emphasis', 1),
            position: 'after',
            content: {
              type: 'emphasis',
              children: [{ type: 'text', value: 'y' }],
            },
          },
        ],
        expected: { code: 'invalid-result' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('removing the first block of a list item', () => {
    it.each<Case>([
      {
        name: 'next block is indented code',
        source: '- a\n\n      code\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '-     code\n' },
      },
      {
        name: 'next block is a paragraph (loose item, loose list)',
        source: '- a\n\n  b\n- c\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- b\n- c\n' },
      },
      {
        name: 'ordered marker',
        source: '1. a\n\n   ```\n   x\n   ```\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '1. ```\n   x\n   ```\n' },
      },
      {
        name: 'inside blockquote',
        source: '> - a\n>\n>   ```\n>   x\n>   ```\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '> - ```\n>   x\n>   ```\n' },
      },
      {
        name: 'remove first two of three blocks',
        source: '- a\n\n  b\n\n  ```\n  x\n  ```\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          { action: 'remove', target: pick('paragraph', 1) },
        ],
        expected: { source: '- ```\n  x\n  ```\n' },
      },
      {
        name: 'next is setext heading',
        source: '- a\n\n  b\n  ---\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- b\n  ---\n' },
      },
      {
        name: 'remove first para + insert before next block',
        source: '- a\n\n  ```\n  x\n  ```\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          {
            action: 'insert',
            target: pick('code'),
            position: 'before',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: '- n\n\n  ```\n  x\n  ```\n' },
      },
      {
        name: 'remove first para + replace next block',
        source: '- a\n\n  ```\n  x\n  ```\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          {
            action: 'replace',
            target: pick('code'),
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: '- n\n' },
      },
      {
        name: 'remove first para + replaceText in next block',
        source: '- a\n\n  ```\n  x\n  ```\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          {
            action: 'replaceText',
            target: pick('code'),
            search: 'x',
            replacement: 'y',
          },
        ],
        expected: { source: '- ```\n  y\n  ```\n' },
      },
      {
        name: 'annotated first paragraph in item',
        source: '- :: { k: 1 }\n  a\n\n  b\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- b\n' },
      },
      {
        name: 'CRLF',
        source: '- a\r\n\r\n  ```\r\n  x\r\n  ```\r\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- ```\r\n  x\r\n  ```\r\n' },
      },
      {
        name: 'next block is a table',
        source: '- a\n\n  | x |\n  | - |\n  | 1 |\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- | x |\n  | - |\n  | 1 |\n' },
      },
      {
        name: 'next is thematic break',
        source: '- a\n\n  ***\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- ***\n' },
      },
      {
        name: 'next is HTML block',
        source: '- a\n\n  <div>\n  x\n  </div>\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- <div>\n  x\n  </div>\n' },
      },
      {
        name: 'empty item after: remove first para, item has blank line then code then next item',
        source: '- a\n\n  ```\n  x\n  ```\n\n- c\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- ```\n  x\n  ```\n\n- c\n' },
      },
      {
        name: 'next block annotated fenced code',
        source: '- a\n\n  :: { k: 1 }\n  ```\n  x\n  ```\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- :: { k: 1 }\n  ```\n  x\n  ```\n' },
      },
      {
        name: 'remove first para + setAttribute on next block',
        source: '- a\n\n  ```\n  x\n  ```\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          { action: 'setAttribute', target: pick('code'), key: 'k', value: 1 },
        ],
        expected: { source: '- :: { k: 1 }\n  ```\n  x\n  ```\n' },
      },
      {
        name: 'next block is indented code (2-space item, tab)',
        source: '- a\n\n  \tcode\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- \tcode\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('delimiters, blockquotes and spaces', () => {
    it.each<Case>([
      {
        name: 'remove only para + insert first into the quote',
        source: '> a\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          {
            action: 'insert',
            target: pick('blockquote'),
            position: 'first',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: '> n\n' },
      },
      {
        name: 'remove only para + insert last into the quote',
        source: '> a\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          {
            action: 'insert',
            target: pick('blockquote'),
            position: 'last',
            content: {
              type: 'paragraph',
              children: [{ type: 'text', value: 'n' }],
            },
          },
        ],
        expected: { source: '> n\n' },
      },
      {
        name: 'emphasis copied after itself',
        source: 'w *b* c\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: {
              type: 'emphasis',
              children: [{ type: 'text', value: 'b' }],
            },
          },
        ],
        expected: { source: 'w *b*_b_ c\n' },
      },
      {
        name: 'strong after strong',
        source: 'w **b** c\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('strong'),
            position: 'after',
            content: {
              type: 'strong',
              children: [{ type: 'text', value: 'x' }],
            },
          },
        ],
        expected: { source: 'w **b**__x__ c\n' },
      },
      {
        name: 'list after list',
        source: '- a\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('list'),
            position: 'after',
            content: {
              type: 'list',
              ordered: false,
              spread: false,
              children: [
                {
                  type: 'listItem',
                  spread: false,
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'text', value: 'x' }],
                    },
                  ],
                },
              ],
            },
          },
        ],
        expected: { source: '- a\n\n+ x\n' },
      },
      {
        name: 'ordered list after ordered',
        source: '1. a\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('list'),
            position: 'after',
            content: {
              type: 'list',
              ordered: true,
              spread: false,
              children: [
                {
                  type: 'listItem',
                  spread: false,
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'text', value: 'x' }],
                    },
                  ],
                },
              ],
            },
          },
        ],
        expected: { source: '1. a\n\n1) x\n' },
      },
      {
        name: 'list between - and + lists',
        source: '- a\n\n+ b\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('list'),
            position: 'after',
            content: {
              type: 'list',
              ordered: false,
              spread: false,
              children: [
                {
                  type: 'listItem',
                  spread: false,
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'text', value: 'x' }],
                    },
                  ],
                },
              ],
            },
          },
        ],
        expected: { source: '- a\n\n* x\n\n+ b\n' },
      },
      {
        name: 'replace list with a list beside a - list',
        source: '- a\n\n+ b\n',
        edits: (pick) => [
          {
            action: 'replace',
            target: pick('list', 1),
            content: {
              type: 'list',
              ordered: false,
              spread: false,
              children: [
                {
                  type: 'listItem',
                  spread: false,
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'text', value: 'x' }],
                    },
                  ],
                },
              ],
            },
          },
        ],
        expected: { source: '- a\n\n+ x\n' },
      },
      {
        name: 'nested list content with item lines',
        source: '- a\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('list'),
            position: 'after',
            content: {
              type: 'list',
              ordered: false,
              spread: false,
              children: [
                {
                  type: 'listItem',
                  spread: false,
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'text', value: 'x' }],
                    },
                    {
                      type: 'list',
                      ordered: false,
                      spread: false,
                      children: [
                        {
                          type: 'listItem',
                          spread: false,
                          children: [
                            {
                              type: 'paragraph',
                              children: [{ type: 'text', value: 'y' }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        ],
        expected: { source: '- a\n\n+ x\n  - y\n' },
      },
      {
        name: 'nested quote: remove inner quote (only child)',
        source: '> > a\n',
        edits: (pick) => [{ action: 'remove', target: pick('blockquote', 1) }],
        expected: { source: '>\n' },
      },
      {
        name: 'quote in item',
        source: '- > a\n  > b\n- c\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '- >\n- c\n' },
      },
      {
        name: 'lazy continuation',
        source: '> a\nb\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '>\n' },
      },
      {
        name: 'quote then paragraph after',
        source: '> a\n\nq\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '>\n\nq\n' },
      },
      {
        name: 'remove both paragraphs of a quote',
        source: '> a\n>\n> b\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          { action: 'remove', target: pick('paragraph', 1) },
        ],
        expected: { source: '>\n' },
      },
      {
        name: 'annotated only para',
        source: '> :: { k: 1 }\n> a\n',
        edits: (pick) => [{ action: 'remove', target: pick('paragraph') }],
        expected: { source: '>\n' },
      },
      {
        name: 'item marker line: remove *b* + replaceText " c" -> "    C"',
        source: '- *b* c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: ' c',
            replacement: '    C',
          },
        ],
        expected: { source: '- C\n' },
      },
      {
        name: 'heading: remove *b* + replaceText " c" -> "  C"',
        source: '# *b* c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('heading'),
            search: ' c',
            replacement: '  C',
          },
        ],
        expected: { source: '# C\n' },
      },
      {
        name: 'line end: replaceText "a " -> "z  " (would be hard break)',
        source: 'a *b*\nc\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: 'a ',
            replacement: 'z  ',
          },
        ],
        expected: { source: 'z\nc\n' },
      },
      {
        name: 'quote line start: remove *b* + replaceText " c" -> "    C"',
        source: '> *b* c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: ' c',
            replacement: '    C',
          },
        ],
        expected: { source: '> C\n' },
      },
      {
        name: 'emphasis with attributes after an emphasis',
        source: 'w *b* c\n',
        edits: (pick) => [
          {
            action: 'insert',
            target: pick('emphasis'),
            position: 'after',
            content: {
              type: 'emphasis',
              attributes: { k: 1 },
              children: [{ type: 'text', value: 'x' }],
            },
          },
        ],
        expected: { source: 'w *b*:[*x*]{ k: 1 } c\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('text replacement in labels', () => {
    it.each<Case>([
      {
        name: 'text node ": see [x]" (text index 1)',
        source: '*e*: see [x]\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text', 1),
            search: 'see',
            replacement: 'saw',
          },
        ],
        expected: { source: '*e*: saw [x]\n' },
      },
      {
        name: 'link text node starting ":"',
        source: '[:a [b]](u)\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text'),
            search: 'a',
            replacement: 'z',
          },
        ],
        expected: { source: '[:z [b]](u)\n' },
      },
      {
        name: 'text ": x [x]" search x (two occurrences)',
        source: '*e*: x [x]\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text', 1),
            search: 'x',
            replacement: 'y',
          },
        ],
        expected: { code: 'ambiguous' },
      },
      {
        name: 'text ": see [x]" search "see [x]"',
        source: '*e*: see [x]\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text', 1),
            search: 'see [x]',
            replacement: 'saw [x]',
          },
        ],
        expected: { source: '*e*: saw [x]\n' },
      },
      {
        name: '"**Owner**: bob [lead]", replaceText on the value text node',
        source: '**Owner**: bob [lead]\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text', 1),
            search: 'bob',
            replacement: 'ann',
          },
        ],
        expected: { source: '**Owner**: ann [lead]\n' },
      },
      {
        name: '"**Owner**: bob [bob]", ambiguous search',
        source: '**Owner**: bob [bob]\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text', 1),
            search: 'bob',
            replacement: 'ann',
          },
        ],
        expected: { code: 'ambiguous' },
      },
      {
        name: '"- **Status**: open [P1]" in a list item',
        source: '- **Status**: open [P1]\n',
        edits: (pick) => [
          {
            action: 'replaceText',
            target: pick('text', 1),
            search: 'open',
            replacement: 'done',
          },
        ],
        expected: { source: '- **Status**: done [P1]\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });

  describe('edges left after the last review', () => {
    const paragraph = {
      type: 'paragraph',
      children: [{ type: 'text', value: 'n' }],
    };

    it.each<Case>([
      {
        name: 'S-3r setAttribute on the first paragraph of a bullet item',
        source: '- a\n- b\n',
        edits: (pick) => [
          {
            action: 'setAttribute',
            target: pick('paragraph'),
            key: 'k',
            value: 1,
          },
        ],
        expected: { source: '- :: { k: 1 }\n  a\n- b\n' },
      },
      {
        name: 'S-3r setAttribute on the first paragraph of a loose ordered item',
        source: '1. a\n\n   b\n',
        edits: (pick) => [
          {
            action: 'setAttribute',
            target: pick('paragraph'),
            key: 'k',
            value: 1,
          },
        ],
        expected: { source: '1. :: { k: 1 }\n   a\n\n   b\n' },
      },
      {
        name: 'S-3r setAttribute on the first paragraph of an item in a blockquote',
        source: '> - a\n',
        edits: (pick) => [
          {
            action: 'setAttribute',
            target: pick('paragraph'),
            key: 'k',
            value: 1,
          },
        ],
        expected: { source: '> - :: { k: 1 }\n>   a\n' },
      },
      {
        name: 'A14 replaceText whose second occurrence is inside a removed node',
        source: 'a b\n*b*\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('emphasis') },
          {
            action: 'replaceText',
            target: pick('paragraph'),
            search: 'b',
            replacement: 'z',
          },
          {
            action: 'insert',
            target: pick('paragraph'),
            position: 'after',
            content: paragraph,
          },
        ],
        expected: { source: 'a z\n\nn\n\nq\n' },
      },
      {
        name: 'F1 insertion before a list whose removed paragraph led the document',
        source: 'a\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          {
            action: 'insert',
            target: pick('list'),
            position: 'before',
            content: paragraph,
          },
        ],
        expected: { source: 'n\n\n- c\n' },
      },
      {
        name: 'F1 insertion before a nested list whose item paragraph is removed',
        source: '- a\n  - c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          {
            action: 'insert',
            target: pick('list', 1),
            position: 'before',
            content: paragraph,
          },
        ],
        expected: { source: '- n\n\n  - c\n' },
      },
      {
        name: 'F1 insertion before a quoted list whose removed paragraph led the quote',
        source: '> a\n> - c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph') },
          {
            action: 'insert',
            target: pick('list'),
            position: 'before',
            content: paragraph,
          },
        ],
        expected: { source: '> n\n>\n> - c\n' },
      },
      {
        name: 'F1 insertion before a list whose removed paragraph follows a kept one',
        source: 'x\n\na\n- c\n',
        edits: (pick) => [
          { action: 'remove', target: pick('paragraph', 1) },
          {
            action: 'insert',
            target: pick('list'),
            position: 'before',
            content: paragraph,
          },
        ],
        expected: { source: 'x\n\nn\n\n- c\n' },
      },
      {
        name: 'F2 insertion before the only item of a list that is removed',
        source: '- a\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('listItem') },
          {
            action: 'insert',
            target: pick('listItem'),
            position: 'before',
            content: '- x',
          },
        ],
        expected: { source: '- x\n\nq\n' },
      },
      {
        name: 'F2 insertion after the only item of a list that is removed',
        source: '- a\n\nq\n',
        edits: (pick) => [
          { action: 'remove', target: pick('listItem') },
          {
            action: 'insert',
            target: pick('listItem'),
            position: 'after',
            content: '- x',
          },
        ],
        expected: { source: '- x\n\nq\n' },
      },
      {
        name: 'F2 insertion after both items of a list that are removed',
        source: '> - a\n> - b\n',
        edits: (pick) => [
          { action: 'remove', target: pick('listItem') },
          { action: 'remove', target: pick('listItem', 1) },
          {
            action: 'insert',
            target: pick('listItem', 1),
            position: 'after',
            content: '- x',
          },
        ],
        expected: { source: '> - x\n' },
      },
    ])('should give the reviewed outcome: $name', (testCase) => {
      expect(outcome(testCase)).toEqual(testCase.expected);
    });
  });
});
