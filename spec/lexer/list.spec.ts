import { describe, expect, it } from 'vitest';

import { parse } from '#parse';
import { normalize } from '#tree';

const item = (value: string): object => ({
  type: 'listItem',
  children: [{ type: 'paragraph', children: [{ type: 'text', value }] }],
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
