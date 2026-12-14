import { describe, expect, it } from 'vitest';

import { toRoot } from '#mdcx';
import { parseWithExtents } from '#parse';
import { insertNodes } from '#patcher/nodes';
import { locateNode } from '#patcher/targets';

describe('fn:insertNodes', () => {
  it('should refuse an item when no item of its list gives a marker', () => {
    const { document, extents, definitions, readInline } = parseWithExtents(
      '- a\n- b\n',
      {},
    );
    // the items keep their extents while their markers read as words
    const source = {
      text: 'x a\nx b\n',
      root: toRoot(document),
      newline: '\n',
      extents,
      definitions,
      readInline,
    };
    const item = locateNode(source, ['children', 0, 'children', 0]);

    expect(() =>
      insertNodes(source, [item], { position: 'after', content: '- c' }),
    ).toThrow(
      expect.objectContaining({
        code: 'unsupported',
        message: 'No item of the list gives a marker for the new item.',
      }),
    );
  });
});
