import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { renderHtml } from './render';

import examples from './spec.json';

describe('CommonMark 0.31.2 official examples', () => {
  it.each(examples)('CM-$example [$section]', ({ markdown, html }) => {
    const tree = parse(markdown, { profile: 'commonmark' }).json();

    expect(renderHtml(tree)).toBe(html);
  });
});
