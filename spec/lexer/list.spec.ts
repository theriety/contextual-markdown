import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { stringify } from '#stringify';
import { normalize } from '#tree';

const item = (value: string): object => ({
  type: 'listItem',
  children: [{ type: 'paragraph', children: [{ type: 'text', value }] }],
});

const annotated = (value: string, ref: string): object => ({
  ...item(value),
  ref,
  attributes: { r: true },
});

describe('list item boundaries', () => {
  it('should continue a loose list across blank lines after a closed item annotation', () => {
    const tree = parse(':: common:item #a\n- one\n;;\n\n- two').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          spread: true,
          children: [{ ...item('one'), ref: 'a' }, item('two')],
        },
      ],
    });
  });

  it('should annotate an indented list body as the whole list', () => {
    const tree = parse(':: { a: 1 }#l\n  - a\n  - b\n;;').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          ref: 'l',
          attributes: { a: 1 },
          children: [item('a'), item('b')],
        },
      ],
    });
  });

  it('should continue a loose list at an annotated item after a blank line', () => {
    const tree = parse('- a\n\n:: common:item #b\n- b').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          spread: true,
          children: [item('a'), { ...item('b'), ref: 'b' }],
        },
      ],
    });
  });

  it('should start a separately annotated list at an annotation between items', () => {
    const tree = parse('- a\n:: common: #b\n- b').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        { type: 'list', children: [item('a')] },
        { type: 'list', ref: 'b', children: [item('b')] },
      ],
    });
  });
});

describe('one-line item annotations', () => {
  it('should keep an annotated first item in its list', () => {
    const tree = parse(':: {r: true} #first - First ;;\n- Second\n').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          children: [annotated('First', 'first'), item('Second')],
        },
      ],
    });
  });

  it('should keep an annotated middle item and its own text in one list', () => {
    const tree = parse(
      '- First\n:: {r: true} #second - Second ;;\n- Third\n',
    ).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          children: [
            item('First'),
            annotated('Second', 'second'),
            item('Third'),
          ],
        },
      ],
    });
  });

  it('should keep an annotated last item in the preceding list', () => {
    const tree = parse('- First\n:: {r: true} #second - Second ;;\n').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          children: [item('First'), annotated('Second', 'second')],
        },
      ],
    });
  });

  it('should cover the whole annotation line with the item position', () => {
    const tree = parse('- First\n:: {r: true} #second - Second ;;\n').json();

    expect(tree).toMatchObject({
      children: [
        {
          children: [
            {},
            {
              range: {
                start: { line: 2, column: 1, offset: 8 },
                end: { line: 2, column: 33, offset: 40 },
              },
            },
          ],
        },
      ],
    });
  });

  it('should keep annotated items in a period-ordered list', () => {
    const tree = parse('1. First\n:: #second 2. Second ;;\n3. Third').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          ordered: true,
          children: [
            item('First'),
            { ...item('Second'), ref: 'second' },
            item('Third'),
          ],
        },
      ],
    });
  });

  it('should keep annotated items in a parenthesis-ordered list', () => {
    const tree = parse('2) First\n:: #second 3) Second ;;').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          ordered: true,
          start: 2,
          children: [item('First'), { ...item('Second'), ref: 'second' }],
        },
      ],
    });
  });

  it('should start a new list at an annotated item with another delimiter', () => {
    const tree = parse('1. First\n:: #second 2) Second ;;').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        { type: 'list', ordered: true, children: [item('First')] },
        {
          type: 'list',
          ordered: true,
          start: 2,
          children: [{ ...item('Second'), ref: 'second' }],
        },
      ],
    });
  });

  it('should keep annotated items in a nested list', () => {
    const tree = parse(
      '- Outer\n  - Inner\n  :: {r: true} #inner - Annotated ;;\n- Next',
    ).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          children: [
            {
              type: 'listItem',
              children: [
                {
                  type: 'paragraph',
                  children: [{ type: 'text', value: 'Outer' }],
                },
                {
                  type: 'list',
                  children: [item('Inner'), annotated('Annotated', 'inner')],
                },
              ],
            },
            item('Next'),
          ],
        },
      ],
    });
  });

  it('should keep annotated items in a loose list', () => {
    const tree = parse(
      '- First\n\n:: {r: true} #second - Second ;;\n\n- Third',
    ).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          spread: true,
          children: [
            item('First'),
            annotated('Second', 'second'),
            item('Third'),
          ],
        },
      ],
    });
  });

  it('should keep annotated items in a list inside a blockquote', () => {
    const tree = parse(
      '> - First\n> :: {r: true} #second - Second ;;\n> - Third',
    ).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'blockquote',
          children: [
            {
              type: 'list',
              children: [
                item('First'),
                annotated('Second', 'second'),
                item('Third'),
              ],
            },
          ],
        },
      ],
    });
  });

  it('should keep annotated items in a list with CRLF line endings', () => {
    const tree = parse(
      '- First\r\n:: {r: true} #second - Second ;;\r\n- Third\r\n',
    ).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          children: [
            item('First'),
            annotated('Second', 'second'),
            item('Third'),
          ],
        },
      ],
    });
  });

  it('should keep consecutive annotated items in one list', () => {
    const tree = parse(
      '- First\n:: {r: true} #second - Second ;;\n:: {r: true} #third - Third ;;\n- Fourth',
    ).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          children: [
            item('First'),
            annotated('Second', 'second'),
            annotated('Third', 'third'),
            item('Fourth'),
          ],
        },
      ],
    });
  });

  it('should keep a list made only of annotated items together', () => {
    const tree = parse(
      ':: {r: true} #first - First ;;\n:: {r: true} #second - Second ;;',
    ).json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          children: [
            annotated('First', 'first'),
            annotated('Second', 'second'),
          ],
        },
      ],
    });
  });

  it('should keep a common item selector on a one-line item in its list', () => {
    const tree = parse('- First\n:: common:item #second - Second ;;').json();

    expect(normalize(tree)).toEqual({
      type: 'root',
      children: [
        {
          type: 'list',
          children: [item('First'), { ...item('Second'), ref: 'second' }],
        },
      ],
    });
  });

  it('should keep a bare item selector on one line as a named block', () => {
    const tree = parse('- First\n:: item #second - Second ;;').json();

    expect(normalize(tree)).toMatchObject({
      children: [
        { type: 'list', children: [item('First')] },
        { type: 'item', ref: 'second', children: [{ type: 'list' }] },
      ],
    });
  });

  it('should reject an annotated item without its terminal closer', () => {
    expect(() => parse('- First\n:: {r: true} #second - Second\n')).toThrow(
      'One-line block annotations require a terminal ;;.',
    );
  });

  it('should stringify an annotated item in its own-line form', () => {
    const source = '- First\n:: {r: true} #second - Second ;;\n- Third\n';

    expect(stringify(parse(source))).toBe(
      '- First\n:: { r: true } #second\n- Second\n- Third',
    );
  });

  it('should reparse a stringified annotated item to the same tree', () => {
    const tree = parse('- First\n:: {r: true} #second - Second ;;\n- Third\n');

    expect(normalize(parse(stringify(tree)).json())).toEqual(
      normalize(tree.json()),
    );
  });
});
