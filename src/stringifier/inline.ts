import { readHtml } from '#syntax/inline/html';

import { isMarkdownShape, validateTree } from '#tree';

import { formatInlineAnnotation } from './annotation';

import { createWriterContext } from './context';
import { findDelimiter } from './delimiter';
import { StringifyError } from './errors';
import { selectFormattingMarker, writePlainText } from './inline/formatting';
import {
  findOpener,
  hasMatchingFormattingContent,
  writeReference,
} from './inline/reference';
import {
  hasMetadata,
  hasSelectedMetadata,
  isEmptyApplication,
  writesEveryType,
} from './metadata';
import { formatDestination, formatResourceTitle } from './resource';
import { escapePlainText, escapeText } from './text';

import type { MarkdownShape } from '#tree/validation';

import type { MdcxPhrasingContent } from '#types';

import type { ReferenceLink } from './inline/reference';
import type { StringifyOptions, WriterContext } from './types';

const FORMATTING_CANDIDATE_COUNT = 4;

const FLAT_FORMATTING_CANDIDATE = 3;

/**
 * serializes recursive phrasing through the public boundary
 * @param nodes semantic inline nodes
 * @param options canonical output configuration
 * @returns canonical inline source
 */
export function stringifyInlineContent<A extends string>(
  nodes: ReadonlyArray<MdcxPhrasingContent<A>>,
  options: StringifyOptions = {},
): string {
  validateTree({
    type: 'root',
    children: [{ type: 'paragraph', children: [...nodes] }],
  });

  return writeInline(nodes, createWriterContext(options));
}

/**
 * renders validated phrasing without flattening formatting or rich labels
 * @param nodes ordered phrasing children
 * @param writerContext output configuration
 * @returns inline Markdown and MDCX source
 */
export function writeInline(
  nodes: ReadonlyArray<MdcxPhrasingContent<string>>,
  writerContext: WriterContext,
): string {
  const context = { ...writerContext, isInPhrasing: true };

  if (
    (context.profile !== 'commonmark' && hasAnnotatedContent(nodes, context)) ||
    context.formattingCandidate !== undefined
  ) {
    return writeInlineSequence(nodes, context);
  }

  for (let candidate = 0; candidate < FORMATTING_CANDIDATE_COUNT; candidate++) {
    const source = writeInlineSequence(nodes, {
      ...context,
      formattingCandidate: candidate,
      formattingMarker: candidate % 2 ? '_' : '*',
    });

    if (hasMatchingFormattingContent(source, nodes, context)) {
      return source;
    }
  }

  // directly nested emphasis and strong keep one unambiguous spelling once
  // strong edges alternate markers; the delimiter validator can reject
  // equivalent choices when application metadata appears elsewhere in the run
  if (nodes.some(hasNestedEmphasis)) {
    return writeInlineSequence(nodes, {
      ...context,
      formattingCandidate: FLAT_FORMATTING_CANDIDATE,
      formattingMarker: '*',
    });
  }

  throw new StringifyError(
    'Native inline delimiter arrangement cannot preserve this phrasing tree.',
  );
}

/**
 * detects a strong body whose first or last child is emphasis
 * @param children strong phrasing children
 * @returns whether the delimiter runs would touch at an edge
 */
function hasEmphasisEdge(
  children: ReadonlyArray<MdcxPhrasingContent<string>>,
): boolean {
  return (
    children.at(0)?.type === 'emphasis' || children.at(-1)?.type === 'emphasis'
  );
}

/**
 * detects directly nested emphasis and strong formatting
 * @param node phrasing node
 * @returns whether the node wraps exactly one emphasis or strong child
 */
function hasNestedEmphasis(node: MdcxPhrasingContent<string>): boolean {
  return (
    (node.type === 'strong' || node.type === 'emphasis') &&
    'children' in node &&
    node.children.length === 1 &&
    (node.children.at(0)?.type === 'strong' ||
      node.children.at(0)?.type === 'emphasis')
  );
}

/**
 * checks whether a literal line break may stand beside a node: a hard break
 * already ends the line, and HTML or a code span fenced by a backtick run
 * would open a block at the start of a line
 * @param node phrasing node next to the line break
 * @returns whether the line break may be written literally
 */
function allowsLineBreakBeside(node: MdcxPhrasingContent<string>): boolean {
  return !(
    node.type === 'break' ||
    node.type === 'html' ||
    (node.type === 'inlineCode' && 'value' in node && node.value.includes('``'))
  );
}

/**
 * constructs one bounded delimiter candidate with distinct adjacent marker runs
 * @param nodes ordered phrasing nodes
 * @param context candidate marker selection and output configuration
 * @returns candidate inline source
 */
function writeInlineSequence(
  nodes: ReadonlyArray<MdcxPhrasingContent<string>>,
  context: WriterContext,
): string {
  const parts: string[] = [];
  let text = '';
  let previous: MdcxPhrasingContent<string> | undefined;
  // a shortcut reference opening a paragraph reads with a following `:` as a definition
  let opener: ReferenceLink | undefined;
  let previousMarker: '*' | '_' | undefined;
  const flush = (next?: MdcxPhrasingContent<string>): void => {
    if (text === '') {
      return;
    }

    parts.push(
      context.isInReferenceLabel
        ? formatReferenceText(text)
        : writePlainText(text, context, {
            leading: previous !== undefined && allowsLineBreakBeside(previous),
            trailing: next !== undefined && allowsLineBreakBeside(next),
            isAfterLabel: previous?.type === 'linkReference',
          }),
    );
    text = '';
  };

  for (const node of nodes) {
    if (
      node.type === 'text' &&
      'value' in node &&
      (!hasMetadata(node) ||
        (!hasSelectedMetadata(node, context) &&
          context.profile !== 'commonmark'))
    ) {
      text += node.value;
      previousMarker = undefined;
      continue;
    }

    flush(node);
    previous = node;
    previousMarker = selectFormattingMarker(node, context, previousMarker);
    const nodeContext = {
      ...context,
      isAtParagraphStart: false,
      formattingMarker: previousMarker,
    };
    const source = writeInlineNode(node, nodeContext);

    if (opener !== undefined && parts.length === 1 && source.startsWith(':')) {
      parts[0] = writeInlineNode(
        { ...opener, referenceType: 'collapsed' },
        nodeContext,
      );
    }

    opener = parts.length === 0 ? findOpener(node, source, context) : undefined;
    parts.push(source);
  }

  flush();

  return parts.join('');
}

/**
 * selects native semantics only after complete shape validation
 * @param node semantic phrasing node
 * @param context output configuration
 * @returns one inline construct
 */
function writeInlineNode(
  node: MdcxPhrasingContent<string>,
  context: WriterContext,
): string {
  if (!isMarkdownShape(node) || isEmptyApplication(node)) {
    if (context.profile === 'commonmark') {
      throw new StringifyError(
        'CommonMark cannot represent application inline constructs.',
      );
    }

    // a named inline node's label keeps to one line
    const body = writeInline(node.children, {
      ...context,
      isInParagraph: false,
    });

    return formatInlineAnnotation({ node, body, context, isNamed: true });
  }

  if (
    context.profile === 'commonmark' &&
    (hasMetadata(node) || ['inlineMath', 'delete'].includes(node.type))
  ) {
    throw new StringifyError(
      `CommonMark cannot represent ${node.type} extensions or semantic metadata.`,
    );
  }

  const body = writeMarkdownInline(node, context);

  return node.type === 'html'
    ? body
    : formatInlineAnnotation({ node, body, context, isNamed: false });
}

/**
 * serializes standard phrasing fields with context-safe delimiters
 * @param node validated Markdown shape
 * @param context output configuration
 * @returns native inline source
 */
function writeMarkdownInline(
  node: Extract<MarkdownShape, MdcxPhrasingContent<string>>,
  context: WriterContext,
): string {
  switch (node.type) {
    case 'text':
      if (node.value === '' && hasSelectedMetadata(node, context)) {
        throw new StringifyError(
          'Empty annotated native text has no inferred Markdown target.',
        );
      }

      return escapePlainText(node.value);
    case 'inlineCode':
      return writeCodeSpan(
        context.isInTable
          ? node.value.replace(/\|/g, String.raw`\|`)
          : node.value,
      );
    case 'inlineMath':
      throw new StringifyError(
        'Inline math has no approved MDCX source grammar; only whole-line display math is supported.',
      );
    case 'html': {
      if (hasMetadata(node) && hasSelectedMetadata(node, context)) {
        throw new StringifyError(
          'HTML annotations require a block target; inline HTML cannot preserve semantic metadata.',
        );
      }

      if (readHtml(node.value) !== node.value) {
        throw new StringifyError(
          'Inline HTML must contain exactly one representable HTML token.',
        );
      }

      return node.value;
    }
    case 'break':
      return '\\\n';
    case 'emphasis':
    case 'strong':
    case 'delete':
      return writeFormatting(node, context);
    case 'link':
      return `[${writeLinkContent(node, context)}](${formatDestination(node.url)}${formatResourceTitle(node.title)})`;
    case 'image':
      return `![${escapeText(node.alt ?? '')}](${formatDestination(node.url)}${formatResourceTitle(node.title)})`;
    case 'linkReference':
      return writeReference(node, writeLinkContent(node, context), context);
    default:
      return `!${writeReference(node, escapeText(node.alt ?? ''), context)}`;
  }
}

/**
 * verifies label formatting independently across the resource bracket boundary
 * @param node native link or reference link
 * @param context containing output configuration
 * @returns recursively serialized label
 */
function writeLinkContent(
  node: Extract<MarkdownShape, { type: 'link' | 'linkReference' }>,
  context: WriterContext,
): string {
  return writeInline(node.children, {
    ...context,
    formattingCandidate: undefined,
    isInReferenceLabel:
      context.isInReferenceLabel ??
      (node.type === 'linkReference' && node.referenceType !== 'full'),
  });
}

/**
 * preserves formatting nesting with native delimiters
 * @param node semantic formatting node
 * @param context active output context
 * @returns delimited phrasing
 */
function writeFormatting(
  node: Extract<MarkdownShape, { type: 'emphasis' | 'strong' | 'delete' }>,
  context: WriterContext,
): string {
  const selected = context.formattingMarker ?? '*';
  // a strong run opening or closing on emphasis needs a distinct inner marker:
  // a shared marker merges into `***`, which always reads as emphasis(strong)
  const isAlternating =
    (node.type === 'strong' && hasEmphasisEdge(node.children)) ||
    ((context.profile === 'commonmark' || !writesEveryType(context)) &&
      context.formattingCandidate !== FLAT_FORMATTING_CANDIDATE);
  const body = writeInline(node.children, {
    ...context,
    formattingMarker: isAlternating ? (selected === '*' ? '_' : '*') : selected,
  });

  if (body === '') {
    throw new StringifyError(
      `Empty ${node.type} has no native Markdown representation.`,
    );
  }

  const marker =
    node.type === 'emphasis'
      ? selected
      : node.type === 'strong'
        ? selected.repeat(2)
        : '~~';

  return `${marker}${body}${marker}`;
}

/**
 * chooses a code-span fence and padding that preserves literal spaces
 * @param value opaque inline-code literal
 * @returns code-span source
 */
function writeCodeSpan(value: string): string {
  if (value.includes('\0')) {
    throw new StringifyError('Inline code cannot preserve NUL.');
  }

  const fence = findDelimiter(value, '`', 1);
  const shouldPad =
    value.startsWith('`') ||
    value.endsWith('`') ||
    (value.startsWith(' ') && value.endsWith(' ') && /[^ ]/.test(value));

  return `${fence}${shouldPad ? ' ' : ''}${value}${shouldPad ? ' ' : ''}${fence}`;
}

/**
 * escapes active label punctuation while retaining source association whitespace
 * @param value semantic text
 * @returns literal label source
 */
function formatReferenceText(value: string): string {
  return value.replace(/[\\`*_[\]<>&]/g, String.raw`\$&`);
}

/**
 * detects annotations anywhere inside a native formatting candidate
 * @param nodes complete phrasing subtree
 * @param context selected metadata categories
 * @returns whether native-only delimiter projection would discard annotations
 */
function hasAnnotatedContent(
  nodes: ReadonlyArray<MdcxPhrasingContent<string>>,
  context: WriterContext,
): boolean {
  return nodes.some(
    (node) =>
      hasSelectedMetadata(node, context) ||
      ('children' in node && hasAnnotatedContent(node.children, context)),
  );
}
