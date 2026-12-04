import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

describe('fn:parse', () => {
  describe('native annotation targets', () => {
    it('should validate a table cell closing reference against its own opener', () => {
      expect(() =>
        parse('| A |\n| --- |\n| :: common: {}#cell x ;; #other |'),
      ).toThrow();
    });

    it('should validate a table row closing reference against its own opener', () => {
      expect(() =>
        parse('| A |\n| --- |\n:: common: {}#row | x | ;; #other'),
      ).toThrow();
    });

    it('should preserve unmatched ordinary braces in table text', () => {
      expect(parse('| A |\n| --- |\n| {ordinary |').json()).toMatchObject({
        children: [
          {
            type: 'table',
            children: [
              { type: 'tableRow' },
              { children: [{ children: [{ value: '{ordinary' }] }] },
            ],
          },
        ],
      });
    });

    it('should annotate a complete heading directly with a namespace-only selector', () => {
      expect(
        parse(':: notion: {audit: true}#heading ## Title ;;').json(),
      ).toMatchObject({
        children: [
          {
            type: 'heading',
            kind: 'notion',
            form: 'block',
            depth: 2,
            ref: 'heading',
            attributes: { audit: true },
            children: [{ value: 'Title' }],
          },
        ],
      });
    });

    it('should reject an unterminated one-line annotation', () => {
      expect(() => parse(':: common: {} # Title')).toThrow();
    });

    it('should not recognize block annotations inside running prose', () => {
      expect(parse('before :: notion: {} content ;;').json()).toMatchObject({
        children: [
          {
            type: 'paragraph',
            children: [
              { type: 'text', value: 'before :: notion: {} content ;;' },
            ],
          },
        ],
      });
    });

    it('should preserve list grouping when annotating an individual item', () => {
      expect(
        parse(':: {audit: true}#first - First ;;\n- Second').json(),
      ).toMatchObject({
        children: [
          {
            type: 'list',
            children: [
              {
                type: 'listItem',
                ref: 'first',
                attributes: { audit: true },
                children: [
                  { type: 'paragraph', children: [{ value: 'First' }] },
                ],
              },
              {
                type: 'listItem',
                children: [
                  { type: 'paragraph', children: [{ value: 'Second' }] },
                ],
              },
            ],
          },
        ],
      });
    });

    it('should attach a namespace-only multiline annotation to the whole list', () => {
      expect(
        parse(':: notion: {}#list\n  - First\n  - Second\n;; #list').json(),
      ).toMatchObject({
        children: [
          {
            type: 'list',
            kind: 'notion',
            form: 'block',
            ref: 'list',
            children: [{ type: 'listItem' }, { type: 'listItem' }],
          },
        ],
      });
    });

    it('should annotate table rows and cells without adding wrapper children [R17]', () => {
      expect(
        parse(
          '| A | B |\n| --- | --- |\n:: common: {audit: true}#row | :: common: {}#cell x ;; | y | ;;',
        ).json(),
      ).toMatchObject({
        children: [
          {
            type: 'table',
            children: [
              { type: 'tableRow' },
              {
                type: 'tableRow',
                ref: 'row',
                attributes: { audit: true },
                children: [
                  {
                    type: 'tableCell',
                    ref: 'cell',
                    children: [{ value: 'x' }],
                  },
                  { type: 'tableCell' },
                ],
              },
            ],
          },
        ],
      });
    });

    it('should preserve quoted mapping pipes inside a table cell [R18]', () => {
      expect(
        parse(
          '| A | B |\n| --- | --- |\n| x\\|y | :note[z]{note: "a|b"} |',
        ).json(),
      ).toMatchObject({
        children: [
          {
            type: 'table',
            children: [
              { type: 'tableRow' },
              {
                children: [
                  { children: [{ value: 'x|y' }] },
                  { children: [{ type: 'note', attributes: { note: 'a|b' } }] },
                ],
              },
            ],
          },
        ],
      });
    });

    it('should retain separator-looking data rows after the structural delimiter [R19]', () => {
      expect(parse('| A |\n| --- |\n| --- |').json()).toMatchObject({
        children: [
          {
            type: 'table',
            children: [
              { type: 'tableRow' },
              {
                type: 'tableRow',
                children: [{ children: [{ value: '---' }] }],
              },
            ],
          },
        ],
      });
    });

    it('should treat native-looking named constructs as application shapes [R22]', () => {
      expect(parse(':: notion:heading\n  Paragraph').json()).toMatchObject({
        children: [
          {
            type: 'heading',
            kind: 'notion',
            form: 'block',
            children: [{ type: 'paragraph' }],
          },
        ],
      });
    });

    it('should preserve nested explicit layout content and column metadata [R20, R21]', () => {
      expect(
        parse(
          ':: notion:layout#layout\n  :: notion:column {ratio: 2, label: Primary}#main\n    One.\n\n    Two.\n\n    - Item\n\n    ```js\n    literal\n    ```',
        ).json(),
      ).toMatchObject({
        children: [
          {
            type: 'layout',
            kind: 'notion',
            ref: 'layout',
            children: [
              {
                type: 'column',
                ref: 'main',
                attributes: { ratio: 2, label: 'Primary' },
                children: [
                  { type: 'paragraph' },
                  { type: 'paragraph' },
                  { type: 'list' },
                  { type: 'code', lang: 'js', value: 'literal' },
                ],
              },
            ],
          },
        ],
      });
    });
  });
});
