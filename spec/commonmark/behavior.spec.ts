import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import examples from './behavior.json';

import { renderHtml } from './render';

const options = { profile: 'commonmark' as const };

describe('CommonMark behavior registry', () => {
  for (const { id, name, markdown, html } of examples) {
    it(`${id} ${name}`, () => {
      const tree = parse(markdown, options).json();

      expect(renderHtml(tree)).toBe(html);
    });
  }
});
