import { createContext, createSourceView } from '#lexer/source';

import type { SourceContext, SourceView } from '#lexer/types';
import type { MdcxNode } from '#types';

/**
 * retains original lexical positions only for an unchanged source body
 * @param source requested recursive input
 * @param parent owning original parser context
 * @param body original lexical body and its source mapping
 * @returns native fragment input with truthful source-coordinate ownership
 */
export function createFragmentSource(
  source: string,
  parent: SourceContext,
  body: SourceView,
): { context: SourceContext; view: SourceView; isOriginal: boolean } {
  const isOriginal = source === body.text;
  const context = isOriginal
    ? { ...parent }
    : createContext(source, parent.options);
  context.options = {
    ...parent.options,
    document: undefined,
    onNode: undefined,
  };
  context.budget = parent.budget;
  context.definitions = parent.definitions;

  return {
    context,
    view: isOriginal ? body : createSourceView(source),
    isOriginal,
  };
}

/**
 * copies synthetic helper nodes without claiming fragment offsets are document positions
 * @param node helper-produced native subtree
 * @returns a copy retaining semantic fields without invented source locations
 */
export function omitSourceRanges<Node extends MdcxNode<string>>(
  node: Node,
): Node {
  const copy = { ...node };
  delete copy.range;
  if ('children' in node) {
    Object.assign(copy, { children: node.children.map(omitSourceRanges) });
  }

  return copy;
}
