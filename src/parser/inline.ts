import { mergeMetadataRange } from '#lexer/controls';

import { InlineScanner } from '#syntax/inline/scanner';

import { readExtents, recordExtents } from './extents';
import {
  buildAnnotation,
  readInlineSelector,
  readInlineSuffix,
} from './inline/annotation';

import { AST_SINK } from './inline/sink';

import type { SourceContext, SourceView } from '#lexer/types';

import type { MdcxPhrasingContent, SourcePosition, SourceRange } from '#types';

import type { InlineSuffix } from './inline/annotation';

/**
 * resolves a complete inline region using original source coordinates
 * @param view mapped source region
 * @param context shared document context
 * @returns recursive phrasing nodes
 */
export function parseInline(
  view: SourceView,
  context: SourceContext,
): Array<MdcxPhrasingContent<string>> {
  context.budget.enter();
  const explicitKinds = new WeakMap<MdcxPhrasingContent<string>, string>();

  try {
    return new InlineScanner({
      view,
      context,
      sink: AST_SINK,
      definitions: context.definitions,
      isStrikethroughEnabled: context.options.profile !== 'commonmark',
      annotations:
        context.options.profile === 'commonmark'
          ? undefined
          : {
              open: readInlineSelector,
              /**
               * applies MDCX semantics after complete bracket recognition
               * @param input recognized annotation and source boundaries
               * @returns canonical node and complete suffix boundary
               */
              close(input) {
                const { selector, children, end, range } = input;
                const suffix = readInlineSuffix(view, end, context);
                const node = buildAnnotation({
                  selector,
                  suffix,
                  children,
                  context,
                  position: range.start,
                  explicitKinds,
                });
                const positioned = locateAnnotation(node, suffix, {
                  view,
                  context,
                  start: range.start,
                });
                const explicitKind =
                  selector.kind ??
                  (selector.type === undefined &&
                  children.length === 1 &&
                  children[0]
                    ? explicitKinds.get(children[0])
                    : undefined);

                if (explicitKind !== undefined) {
                  explicitKinds.set(positioned, explicitKind);
                }

                return {
                  node: positioned,
                  end: suffix.end,
                };
              },
            },
    }).scan();
  } finally {
    context.budget.leave();
  }
}

/**
 * places a built annotation at its source extent, including its suffix
 * @param node annotation built from its selector, suffix and children
 * @param suffix the annotation's metadata suffix and where it ends
 * @param source mapped region, document context and the annotation's first position
 * @param source.view mapped source region
 * @param source.context shared document context
 * @param source.start position of the annotation's opening colon
 * @returns the annotation with its range; the extents of its mapping and reference are recorded in the context
 */
function locateAnnotation<N extends { type: string; range?: SourceRange }>(
  node: N,
  suffix: InlineSuffix,
  source: { view: SourceView; context: SourceContext; start: SourcePosition },
): N & { range: SourceRange } {
  const { view, context, start } = source;
  const positioned = {
    ...node,
    range: {
      start,
      end: context.locate(
        view.mapOffset(suffix.end),
        view.mapOffset(suffix.end),
      ).end,
    },
  };
  // an anonymous annotation keeps the extents its target already recorded
  // for metadata it does not supply itself
  recordExtents(
    context,
    positioned,
    mergeMetadataRange(readExtents(context.extents, node), suffix, {
      hasOuterAttributes: Object.keys(suffix.attributes ?? {}).length > 0,
    }),
  );

  return positioned;
}
