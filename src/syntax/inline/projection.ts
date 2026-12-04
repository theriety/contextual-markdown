import { createPosition, createSourceView } from '#lexer/source';

import { InlineScanner } from './scanner';

import type { InlineSink } from './types';

/** sink-driven native projection without application callbacks */
export interface InlineProjectionParams<Node> extends AlternativeTextParams {
  sink: InlineSink<Node>;
  isStrikethroughEnabled?: boolean;
}

/** reference-label source and document association membership */
export interface AlternativeTextParams {
  source: string;
  definitions?: ReadonlySet<string>;
}

/** projects resolved native events immediately without constructing an AST */
const alternativeSink: InlineSink<string> = {
  /**
   * projects a decoded literal
   * @param event recognized literal event
   * @returns textual content
   */
  createLiteral(event) {
    return event.type === 'break' ? '\n' : event.value;
  },
  /**
   * projects formatted content as text
   * @param _type resolved formatting role
   * @param children projected descendants
   * @returns joined textual content
   */
  createParent(_type, children) {
    return children.join('');
  },
  /**
   * projects a link or image label as text
   * @param input recognized association
   * @param input.children projected label descendants
   * @returns joined textual content
   */
  createLink({ children }) {
    return children.join('');
  },
  /**
   * retains projection order
   * @param children current projected sequence
   * @param value next projected value
   */
  append(children, value) {
    children.push(value);
  },
};

/**
 * projects native reference-label spelling through the shared recognition engine
 * @param params normalized inline source and available reference identifiers
 * @returns textual alternative without invoking application resolution or hooks
 */
export function projectAlternativeText(params: AlternativeTextParams): string {
  return projectInline({ ...params, sink: alternativeSink }).join('');
}

/**
 * resolves native inline syntax directly into a caller-selected read-only projection
 * @param params source, association membership, and projection sink
 * @returns projected values without constructing canonical AST nodes
 */
export function projectInline<Node>(
  params: InlineProjectionParams<Node>,
): Node[] {
  const {
    source,
    definitions = new Set<string>(),
    sink,
    isStrikethroughEnabled,
  } = params;
  const getPosition = createPosition(source);

  return new InlineScanner({
    view: createSourceView(source),
    context: {
      /**
       * maps local boundaries for sink diagnostics
       * @param start inclusive source offset
       * @param end exclusive source offset
       * @returns local source span
       */
      locate(start, end) {
        return { start: getPosition(start), end: getPosition(end) };
      },
    },
    definitions,
    sink,
    isStrikethroughEnabled,
  }).scan();
}
