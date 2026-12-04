import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

describe('fn:parse', () => {
  describe('block recognition', () => {
    it('should retain the approved whole-line literal math grammar', () => {
      expect(parse('$$x + y$$').json()).toMatchObject({
        children: [{ type: 'math', value: 'x + y' }],
      });
    });

    it('should disable math and task extensions in the CommonMark profile', () => {
      expect(
        parse('$$x$$\n\n- [x] done', { profile: 'commonmark' }).json(),
      ).toMatchObject({
        children: [
          { type: 'paragraph', children: [{ value: '$$x$$' }] },
          {
            type: 'list',
            children: [
              {
                type: 'listItem',
                children: [{ children: [{ value: '[x] done' }] }],
              },
            ],
          },
        ],
      });
    });

    it('should retain fence marker identity and opening run length [AUD-L01]', () => {
      expect(parse('```` js meta\na\n```\n~~~\nb\n````').json()).toMatchObject({
        children: [
          { type: 'code', lang: 'js', meta: 'meta', value: 'a\n```\n~~~\nb' },
        ],
      });
    });

    it('should preserve blank lines spaces and tabs inside code [AUD-L02]', () => {
      expect(parse('```\n\n  a\t \n\n```').json()).toMatchObject({
        children: [{ type: 'code', value: '\n  a\t \n' }],
      });
    });

    it('should close an unfinished Markdown fence at EOF', () => {
      expect(parse('~~~\n:: note\n;; #literal').json()).toMatchObject({
        children: [{ type: 'code', value: ':: note\n;; #literal' }],
      });
    });

    it('should keep front matter recognition at document start [AUD-L03]', () => {
      expect(parse('Before\n\n---\n\nAfter').json()).toMatchObject({
        children: [
          { type: 'paragraph' },
          { type: 'thematicBreak' },
          { type: 'paragraph' },
        ],
      });
    });

    it('should retain a soft line ending within one paragraph [AUD-B01]', () => {
      expect(parse('First\nsecond\n\nThird').json()).toMatchObject({
        children: [
          {
            type: 'paragraph',
            children: [{ type: 'text', value: 'First\nsecond' }],
          },
          { type: 'paragraph', children: [{ type: 'text', value: 'Third' }] },
        ],
      });
    });

    it('should parse setext and ATX closing syntax [AUD-B02]', () => {
      expect(parse('Title\n=====\n\n## Subtitle ##').json()).toMatchObject({
        children: [
          { type: 'heading', depth: 1, children: [{ value: 'Title' }] },
          { type: 'heading', depth: 2, children: [{ value: 'Subtitle' }] },
        ],
      });
    });

    it('should preserve ordered list starts and multiblock items [AUD-B03]', () => {
      expect(
        parse('3. First\n\n   Second paragraph\n\n4. Next').json(),
      ).toMatchObject({
        children: [
          {
            type: 'list',
            ordered: true,
            start: 3,
            spread: true,
            children: [
              {
                type: 'listItem',
                children: [{ type: 'paragraph' }, { type: 'paragraph' }],
              },
              { type: 'listItem', children: [{ type: 'paragraph' }] },
            ],
          },
        ],
      });
    });

    it('should preserve task-state absence versus unchecked and checked tasks', () => {
      const list = parse('- ordinary\n- [ ] pending\n- [x] done')
        .json()
        .children.at(0);
      expect(list).toMatchObject({
        type: 'list',
        children: [{ type: 'listItem' }, { checked: false }, { checked: true }],
      });

      if (!list || !('children' in list)) {
        throw new Error('Expected list children');
      }

      expect(list.children.at(0)).not.toHaveProperty('checked', false);
    });

    it('should preserve multiple quoted blocks and lazy continuation [AUD-B04]', () => {
      expect(parse('> First\ncontinued\n>\n> Second').json()).toMatchObject({
        children: [
          {
            type: 'blockquote',
            children: [
              { type: 'paragraph', children: [{ value: 'First\ncontinued' }] },
              { type: 'paragraph', children: [{ value: 'Second' }] },
            ],
          },
        ],
      });
    });

    it('should prefer thematic breaks over a competing list marker [AUD-B05]', () => {
      expect(parse('* * *').json()).toMatchObject({
        children: [{ type: 'thematicBreak' }],
      });
    });

    it('should retain ordinary tabs as text and indentation as code [AUD-L04]', () => {
      expect(parse('a\tb\n\n\tcode').json()).toMatchObject({
        children: [
          { type: 'paragraph', children: [{ value: 'a\tb' }] },
          { type: 'code', value: 'code' },
        ],
      });
    });

    it('should use a shared row and cell axis for GFM tables', () => {
      expect(parse('| A | B |\n| :- | -: |\n| x | y |').json()).toMatchObject({
        children: [
          {
            type: 'table',
            align: ['left', 'right'],
            children: [
              {
                type: 'tableRow',
                children: [
                  { type: 'tableCell', children: [{ value: 'A' }] },
                  { type: 'tableCell', children: [{ value: 'B' }] },
                ],
              },
              {
                type: 'tableRow',
                children: [
                  { type: 'tableCell', children: [{ value: 'x' }] },
                  { type: 'tableCell', children: [{ value: 'y' }] },
                ],
              },
            ],
          },
        ],
      });
    });

    it('should recognize a headerless table until a row changes its width', () => {
      expect(parse('| a | b |\n| c | d |\n| e |').json()).toMatchObject({
        children: [
          {
            type: 'table',
            align: [null, null],
            children: [
              {
                type: 'tableRow',
                children: [
                  { type: 'tableCell', children: [{ value: 'a' }] },
                  { type: 'tableCell', children: [{ value: 'b' }] },
                ],
              },
              {
                type: 'tableRow',
                children: [
                  { type: 'tableCell', children: [{ value: 'c' }] },
                  { type: 'tableCell', children: [{ value: 'd' }] },
                ],
              },
            ],
          },
          { type: 'paragraph', children: [{ value: '| e |' }] },
        ],
      });
    });
  });
});
