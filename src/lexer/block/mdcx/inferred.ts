import { isListEvent, recognizeBlocks } from '#lexer/block';
import { readHtmlStart } from '#lexer/block/opaque';
import {
  annotateEvent,
  mergeMetadataRange,
  STRUCTURAL_TYPES,
} from '#lexer/controls';
import { getExtent, joinViews } from '#lexer/source';
import { trimSpace } from '#lexer/whitespace';

import { ParseError } from '#parser/errors';

import { consumeCloser, readOwnedBody } from './body';

import type { BlockResult } from '#lexer/block';
import type { BlockEvent, SourceLine } from '#lexer/types';

import type { BlockInput, OwnedBody } from './body';

/** recognized native content of an inferred annotation before closing */
interface InferredBody {
  /** indentation-owned body, absent for an adjacent unindented target */
  owned: OwnedBody | undefined;
  /** physical target lines including any leading container sentinel */
  targetLines: readonly SourceLine[];
  /** target lines without a leading container sentinel */
  bodyLines: readonly SourceLine[];
  /** whether any target line is the container sentinel */
  hadSentinel: boolean;
  /** recognized native targets */
  remaining: BlockEvent[];
  /** whether sentinel-separated containers share one annotation */
  isMultiContainer: boolean;
  /** first line after the recognized targets, before any closer */
  end: number;
}

/**
 * annotates one complete native target without changing its structure
 * @param input opening context
 * @returns the complete target and its next source line
 */
export function readInferred(input: BlockInput): BlockResult {
  const { lines, index, header } = input;
  const body = readInferredBody(input);
  const { owned, targetLines, hadSentinel } = body;
  const first = body.remaining[0]!;
  const event = resolveInferredEvent(input, body);
  const end = consumeCloser(input, body.end);

  return {
    event: {
      ...event,
      body:
        owned && hadSentinel
          ? joinViews(targetLines.map((line) => line.view))
          : first.view,
      selector: header.type,
      view: getExtent(lines, index, end),
    },
    next: end,
  };
}

/**
 * recognizes the native targets an inferred annotation owns
 * @param input opening context
 * @returns recognized targets and their source boundary
 * @throws {ParseError} when the body does not hold one complete target
 */
function readInferredBody(input: BlockInput): InferredBody {
  const { lines, context, header } = input;
  const { index: target, line: targetLine } = findInferredTarget(input);
  const isIndented = targetLine.view.text.startsWith(
    ' '.repeat(header.indent + 2),
  );
  const owned = isIndented ? readOwnedBody(input, false) : undefined;
  const targetLines =
    owned?.body ?? readHtmlAnnotationLines(input, target, targetLine);
  // A referenced `---` target is the package-neutral container sentinel used
  // by compact adapters. It owns the following indented body and is not a
  // thematic-break child of that body.
  const hadSentinel = targetLines.some(
    (line) => trimSpace(line.view.text) === '---',
  );
  const bodyLines =
    targetLines[0] && trimSpace(targetLines[0].view.text) === '---'
      ? targetLines.slice(1)
      : targetLines;
  const remaining = recognizeBlocks(bodyLines, context, owned ? undefined : 1);
  const isMultiContainer =
    header.type === undefined &&
    remaining.length > 1 &&
    bodyLines.some((line) => trimSpace(line.view.text) === '---') &&
    bodyLines.some((line) => trimSpace(line.view.text).startsWith('::'));

  if (remaining.length === 0 || (remaining.length > 1 && !isMultiContainer)) {
    throw new ParseError(
      'MDCX_AST_INVALID',
      'Native annotation body must contain one complete target.',
      context.locate(input.line.view.mapOffset(0), input.line.end).start,
    );
  }

  const targetEnd = remaining.reduce(
    (end, child) => Math.max(end, child.view.mapOffset(child.view.text.length)),
    targetLine.view.mapOffset(targetLine.view.text.length),
  );

  return {
    owned,
    targetLines,
    bodyLines,
    hadSentinel,
    remaining,
    isMultiContainer,
    end: skipCoveredLines(lines, owned?.end ?? target, targetEnd),
  };
}

/**
 * locates an adjacent native target or the qualified HTML body
 * @param input opening controls and physical source lines
 * @returns the existing adjacent target line and index
 * @throws {ParseError} when the annotation has no adjacent native target
 */
function findInferredTarget(input: BlockInput): {
  index: number;
  line: SourceLine;
} {
  const { lines, index, context, line, header } = input;
  let target = index + 1;

  // qualified HTML owns its literal body; inferred annotations instead need
  // an adjacent target and cannot attach metadata across a blank separator
  if (header.type === 'html') {
    while (target < lines.length && !trimSpace(lines[target]?.view.text)) {
      target++;
    }
  }

  const targetLine = lines[target];

  if (!targetLine || !trimSpace(targetLine.view.text)) {
    throw new ParseError(
      'MDCX_AST_INVALID',
      'Native annotation requires an immediate complete target; a blank line cannot separate them.',
      context.locate(line.view.mapOffset(0), line.end).start,
    );
  }

  return { index: target, line: targetLine };
}

/**
 * bounds an unindented HTML target at the annotation's aligned closing control
 * @param input complete opening context
 * @param target first target line
 * @param targetLine existing target source line
 * @returns original mapped lines available to the native recognizer
 */
function readHtmlAnnotationLines(
  input: BlockInput,
  target: number,
  targetLine: SourceLine,
): readonly SourceLine[] {
  const { lines, header } = input;

  if (!readHtmlStart(targetLine.view.text, false)) {
    return lines.slice(target);
  }

  // only the owning annotation recognizes this control; ordinary CommonMark
  // HTML remains opaque, and indented body markers remain literal HTML bytes
  let end = target;
  const prefix = ' '.repeat(header.indent) + ';;';

  for (let current = lines[end]; current; current = lines[end]) {
    const text = current.view.text;

    if (
      text.startsWith(prefix) &&
      /^(?:[ \t]*#\w[A-Za-z0-9_-]*)?[ \t]*$/.test(text.slice(prefix.length))
    ) {
      break;
    }

    end++;
  }

  return lines.slice(target, end);
}

/**
 * advances past every line that starts within the recognized targets
 * @param lines physical source lines
 * @param start first candidate line
 * @param targetEnd last source offset covered by the recognized targets
 * @returns first line starting after the recognized targets
 */
function skipCoveredLines(
  lines: readonly SourceLine[],
  start: number,
  targetEnd: number,
): number {
  let end = start;

  for (
    let current = lines[end];
    current && current.view.mapOffset(0) <= targetEnd;
    current = lines[end]
  ) {
    end++;
  }

  return end;
}

/**
 * attaches the annotation to the recognized targets
 * @param input opening context
 * @param body recognized targets and their source boundary
 * @returns the annotated target, or a container grouping several targets
 */
function resolveInferredEvent(
  input: BlockInput,
  body: InferredBody,
): BlockEvent {
  const { lines, index, context, header } = input;
  const { owned, bodyLines, hadSentinel, remaining, end } = body;
  const first = remaining[0]!;

  return body.isMultiContainer
    ? {
        type: 'container',
        isCustom: true,
        body: joinViews(bodyLines.map((line) => line.view)),
        selector: header.type,
        namespace: header.namespace,
        attributes: header.attributes,
        ref: header.ref,
        metadataRange: header.metadataRange,
        children: remaining,
        view: getExtent(lines, index, end),
      }
    : hadSentinel &&
        first.ref !== undefined &&
        header.ref !== undefined &&
        first.ref !== header.ref
      ? {
          ...first,
          ref: header.ref,
          metadataRange: mergeMetadataRange(first.metadataRange, header, {
            hasOuterAttributes: false,
          }),
        }
      : owned && isListEvent(first) && !header.type && !header.namespace
        ? annotateEvent(first, header, context)
        : annotateTarget(first, input);
}

/**
 * applies metadata to the complete target or its selected structural item
 * @param event recognized native target
 * @param input opening controls and shared source coordinates
 * @returns annotated event with the same structural ownership
 */
export function annotateTarget(
  event: BlockEvent,
  input: BlockInput,
): BlockEvent {
  const { header, context } = input;
  const expected =
    header.type && (STRUCTURAL_TYPES[header.type] ?? header.type);

  const isStructural =
    !!expected && Object.values(STRUCTURAL_TYPES).includes(expected);

  // a structural selector targets the first item of a list or the first row
  // of a table, which it confirms or conflicts with; a bare header targets the
  // first item of a list
  if (
    (isListEvent(event) &&
      (isStructural || (!expected && !header.namespace))) ||
    (isTableEvent(event) && isStructural)
  ) {
    return {
      ...event,
      children: event.children.map((child, index) =>
        index === 0 ? annotateEvent(child, header, context) : child,
      ),
    };
  }

  return annotateEvent(event, header, context);
}

/**
 * narrows a table event whose rows are present
 * @param event candidate syntax event
 * @returns whether the event is a table with its row collection
 */
function isTableEvent(
  event: BlockEvent,
): event is BlockEvent & { children: BlockEvent[] } {
  return event.type === 'table' && event.children !== undefined;
}
