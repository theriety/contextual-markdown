import { ParseError } from '#parser/errors';

import { recognizeBlocks } from '../block';
import {
  assertCloser,
  findClosingIndex,
  readHeader,
  STRUCTURAL_TYPES,
} from '../controls';
import { getExtent, sliceView, joinViews } from '../source';

import { trimSpaceEnd, trimSpace } from '../whitespace';

import { consumeCloser, readOwnedBody } from './mdcx/body';
import { annotateTarget, readInferred } from './mdcx/inferred';
import { readHtmlStart } from './opaque';

import type { BlockResult } from '../block';
import type { BlockHeader } from '../controls';

import type { BlockEvent, BlockSource } from '../types';

import type { BlockInput } from './mdcx/body';

export {
  annotateEvent,
  assertCloser,
  findClosingIndex,
  readHeader,
} from '../controls';

/**
 * recognizes a whole block envelope with indentation-owned multiline bodies
 * @param source existing current line and its shared source context
 * @returns the resolved block and next line, or null
 */
export function readMdcxBlock(source: BlockSource): BlockResult | null {
  const { lines, index, context, line } = source;
  const header = readHeader(line.view, context);

  if (!header) {
    return null;
  }

  const rest = line.view.text.slice(header.content);
  let following = index + 1;

  while (following < lines.length && !trimSpace(lines[following]?.view.text)) {
    following++;
  }

  const nextText = lines[following]?.view.text ?? '';
  const inferredStructural =
    header.type &&
    STRUCTURAL_TYPES[header.type] &&
    (rest.startsWith('|') ||
      (!rest && /^(?:[-+*][ \t]|\d{1,9}[.)][ \t]|\|)/.test(nextText)));
  // a qualified html selector annotates a complete literal target directly;
  // a named html construct whose body is Markdown retains its own children
  const isNamed =
    header.type !== undefined &&
    header.namespace !== 'common' &&
    !inferredStructural &&
    !(
      header.type === 'html' &&
      readHtmlStart(
        nextText.slice(
          header.indent +
            (nextText.startsWith(' '.repeat(header.indent + 2)) ? 2 : 0),
        ),
        false,
      )
    );
  const input = { lines, index, context, line, header };
  const namedType = isNamed ? header.type : undefined;

  if (rest) {
    return readOneLine(input, namedType);
  }

  return namedType !== undefined
    ? readNamed(input, namedType)
    : readInferred(input);
}

/**
 * builds a one-line whole-target annotation
 * @param input opening context
 * @param namedType recognized custom classification, absent for an inferred target
 * @returns the complete annotated or named block
 */
function readOneLine(
  input: BlockInput,
  namedType: string | undefined,
): BlockResult {
  const { lines: _lines, index, context, line, header } = input;
  const closing = findClosingIndex(line.view.text, header.content);

  if (closing < 0) {
    throw new ParseError(
      'MDCX_CLOSING_MARKER_INVALID',
      'One-line block annotations require a terminal ;;.',
      context.locate(line.view.mapOffset(0), line.end).start,
    );
  }

  assertCloser(line.view.text.slice(closing), header, {
    context,
    view: line.view,
  });
  const body = sliceView(line.view, header.content, closing);
  const trimmed = sliceView(body, 0, trimSpaceEnd(body.text).length);
  const events = recognizeBlocks(
    [{ view: trimmed, end: trimmed.mapOffset(trimmed.text.length) }],
    context,
  );

  if (
    namedType !== undefined &&
    !(
      header.type === 'html' &&
      events.length === 1 &&
      events[0]?.type === 'html'
    )
  ) {
    return {
      event: namedEvent(
        { type: namedType, body: trimmed, children: events, view: line.view },
        header,
      ),
      next: index + 1,
    };
  }

  const event = events.length === 1 ? events[0] : undefined;

  if (!event) {
    throw new ParseError(
      'MDCX_AST_INVALID',
      'One-line annotation must contain one complete target.',
    );
  }

  return {
    event: {
      ...annotateTarget(event, input, true),
      body: trimmed,
      selector: header.type,
      view: line.view,
    },
    next: index + 1,
  };
}

/**
 * gathers the indentation-owned body of a named application block
 * @param input opening context
 * @param type recognized named classification
 * @returns the complete target and its next source line
 */
function readNamed(input: BlockInput, type: string): BlockResult {
  const { lines, index, context, header } = input;
  const owned = readOwnedBody(input);
  const target = lines[index + 1];
  // an empty named body may continue on the next line, but an opener starts a
  // sibling and a closer is asserted against this opener, never body content
  if (
    owned.body.length === 0 &&
    target &&
    trimSpace(target.view.text) &&
    !/^(?::: |;;)/u.test(target.view.text.slice(header.indent))
  ) {
    const end = consumeCloser(input, index + 2);

    return {
      event: {
        type,
        isCustom: true,
        body: target.view,
        selector: header.type,
        namespace: header.namespace,
        attributes: header.attributes,
        ref: header.ref,
        view: getExtent(lines, index, end),
      },
      next: end,
    };
  }
  const children = recognizeBlocks(owned.body, context);
  const end = consumeCloser(input, owned.end);

  return {
    event: {
      type,
      isCustom: true,
      body: joinViews(owned.body.map((line) => line.view)),
      selector: header.type,
      namespace: header.namespace,
      attributes: header.attributes,
      ref: header.ref,
      children,
      view: getExtent(lines, index, end),
    },
    next: end,
  };
}

/**
 * retains a named lexical body and its authoritative source selectors
 * @param body resolved semantic body event
 * @param header original opening selectors
 * @returns complete lexical application event
 */
function namedEvent(body: BlockEvent, header: BlockHeader): BlockEvent {
  return {
    ...body,
    isCustom: true,
    selector: header.type,
    namespace: header.namespace,
    attributes: header.attributes,
    ref: header.ref,
  };
}
