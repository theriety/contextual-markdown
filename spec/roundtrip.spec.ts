import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

const SOURCES = [
  '[foo!]: /x\n\n[foo!]',
  '[a\\*]: /x\n\n[a\\*]',
  '[a&amp;]: /x\n\n[a&amp;]',
  '[MiXeD\\[&amp;\\]]: /x\n\n[MiXeD\\[&amp;\\]]',
  '[MiXeD\\[&amp;\\]]: /x\n\n[label][MiXeD\\[&amp;\\]]',
  '[MiXeD\\[&amp;\\]]: /x\n\n![MiXeD\\[&amp;\\]][]',
  ':: notion:callout {tone: info}#notice\n  Remember **this**.\n;; #notice',
  '::custom:layout#layout\n  :: custom:column {ratio: 2}#main\n    Main\n  :: custom:column {ratio: 1}#aside\n    Aside',
  ':custom:marker[]{enabled: false, value: null}#marker',
  ':: custom:heading#empty',
  ':: notion:table {headers: false}#app-table\n  Data remains an application construct.',
  ':: custom:note {title: "0012", style: {color: red}, tags: [one, two]}#styled\n  Styled',
  '[![Build](badge.svg)](https://example.com)',
  '**`x`**',
  '> First paragraph\n>\n> Second paragraph',
  '- Ordinary\n- [ ] Unchecked\n- [x] Checked',
  '$$x+y$$',
];

describe('source canonicalization', () => {
  describe.each(['all', 'auto', 'none'] as const)(
    '%s closing policy',
    (closingMarkers) => {
      it.each(SOURCES)(
        'should preserve semantics and stabilize immediately for %s',
        (source) => {
          const ast = parse(source).json();
          const canonical = stringify(ast, {
            closingMarkers,
            includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
          });
          const reparsed = parse(canonical).json();
          expect(normalize(reparsed)).toEqual(normalize(ast));
          expect(
            stringify(reparsed, {
              closingMarkers,
              includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
            }),
          ).toBe(canonical);
        },
      );
    },
  );
});
