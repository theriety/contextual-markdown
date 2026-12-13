import { stringifyAnnotationMapping } from '#parser/annotation';

import { indent } from './indentation';
import { hasSelectedMetadata, writesBareType, writesKind } from './metadata';

import type { MdcxNode } from '#types';

import type { WriterContext } from './types';

/** canonical block envelope inputs */
export interface BlockAnnotationParams {
  node: MdcxNode<string>;
  body: string;
  context: WriterContext;
  isNamed: boolean;
}

const STRUCTURAL_SELECTORS = new Map([
  ['listItem', 'item'],
  ['tableRow', 'row'],
  ['tableCell', 'cell'],
]);

/**
 * encloses one complete inline target using the selected annotation fields
 * @param params semantic node, emitted body and inclusion policy
 * @returns selected inline annotation or native body
 */
export function formatInlineAnnotation(params: BlockAnnotationParams): string {
  const { node, body, context, isNamed } = params;
  if (!hasSelectedMetadata(node, context)) {
    return body;
  }
  const selector = formatSelector(node, context, isNamed ? node.type : '');

  return `:${selector}[${body}]${formatAnnotationSuffix(node, false, context)}`;
}

/**
 * emits intrinsically bounded table metadata or a multiline native envelope
 * @param node target metadata
 * @param body complete one-line target
 * @param context shared annotation emission policy
 * @returns annotated target with only selected closing markers
 */
export function formatLineAnnotation(
  node: MdcxNode<string>,
  body: string,
  context: WriterContext,
): string {
  if (!['tableRow', 'tableCell'].includes(node.type)) {
    return formatBlockAnnotation({ node, body, context, isNamed: false });
  }
  if (!hasSelectedMetadata(node, context)) {
    return body;
  }
  // a namespace-only header ends a table, so rows and cells name their type
  const selector = formatSelector(
    node,
    context,
    node.type === 'tableRow' ? 'row' : 'cell',
  );
  const closing =
    context.includes.includes('closing') && context.closingMarkers === 'all'
      ? ' ;;'
      : '';

  const suffix = formatAnnotationSuffix(node, true, context);

  // MDCX annotates a row on a structural line preceding its body; cells and
  // the CommonMark profile keep the inline annotation form
  const header = selector === '' ? '::' : `:: ${selector}`;

  return context.profile === 'commonmark' || node.type === 'tableCell'
    ? `${header}${suffix} ${body}${closing}`
    : `${header}${suffix}\n${body}${closing}`;
}

/**
 * emits an inferred native block or named application container
 * @param params owning node, body and canonical configuration
 * @returns namespace-protected block source
 */
export function formatBlockAnnotation(params: BlockAnnotationParams): string {
  const { node, body, isNamed } = params;

  if (!hasSelectedMetadata(node, params.context)) {
    return body;
  }

  const isHtml = !isNamed && node.type === 'html';
  const classification =
    isNamed || isHtml ? node.type : (STRUCTURAL_SELECTORS.get(node.type) ?? '');
  const selector = formatSelector(node, params.context, classification);
  const hasType = selector !== '';
  const header = hasType ? `:: ${selector}` : '::';
  const lines = [
    `${header}${formatAnnotationSuffix(node, true, params.context)}`,
  ];

  if (body !== '') {
    // list boundaries keep their closing assertion outside even empty items;
    // literal HTML boundaries remain independent of HTML closing tags; a body
    // written without its selector annotates one unindented line that is not
    // itself a control, while a classified named block owns only indented lines
    lines.push(
      node.type === 'list' ||
        isHtml ||
        (isNamed && (hasType || body.includes('\n') || isControlLine(body)))
        ? indent(body)
        : body,
    );
  }

  if (shouldClose(params)) {
    lines.push(
      `;;${params.context.includes.includes('reference') ? formatReferenceSuffix(node, ' ') : ''}`,
    );
  }

  return lines.join('\n');
}

/**
 * serializes only semantic attributes and the explicit identity suffix
 * @param node owning node
 * @param isBlock whether horizontal block spacing applies
 * @param context shared inclusion policy
 * @returns canonical suffix
 */
export function formatAnnotationSuffix(
  node: MdcxNode<string>,
  isBlock: boolean,
  context: WriterContext,
): string {
  const attributes = context.includes.includes('attributes')
    ? (node.attributes ?? {})
    : {};
  const mapping =
    Object.keys(attributes).length === 0
      ? ''
      : stringifyAnnotationMapping(attributes);
  const prefix = mapping && isBlock ? ' ' : '';

  return `${prefix}${mapping}${context.includes.includes('reference') ? formatReferenceSuffix(node, isBlock ? ' ' : '') : ''}`;
}

/**
 * evaluates optional closing policy from semantic containment
 * @param params complete envelope inputs
 * @returns whether the optional closing assertion is emitted
 */
function shouldClose(params: BlockAnnotationParams): boolean {
  const { node, context, isNamed } = params;

  return (
    context.includes.includes('closing') &&
    (context.closingMarkers === 'all' ||
      (context.closingMarkers === 'auto' &&
        'children' in node &&
        node.children.length > 1 &&
        (isNamed || ['blockquote', 'list', 'listItem'].includes(node.type))))
  );
}

/**
 * spells an existing identity without generating one
 * @param node identity owner
 * @param prefix separating source whitespace
 * @returns identity suffix or empty source
 */
function formatReferenceSuffix(node: MdcxNode<string>, prefix = ''): string {
  return node.ref === undefined ? '' : `${prefix}#${node.ref}`;
}

/**
 * detects a line the reader would take as an annotation opener or closer
 * @param line single-line serialized body
 * @returns whether the line starts an MDCX control
 */
function isControlLine(line: string): boolean {
  return /^(?::: |;;)/u.test(line);
}

/**
 * writes a node's selector: `kind:type`, the type alone when the reader's
 * default kind supplies the kind, or nothing
 * @param node semantic node
 * @param context inclusion policy
 * @param classification type written after the kind, empty for an inferred type
 * @returns selector source without surrounding spaces
 */
function formatSelector(
  node: MdcxNode<string>,
  context: WriterContext,
  classification: string,
): string {
  if (writesKind(node, context)) {
    return `${node.kind ?? 'common'}:${classification}`;
  }

  return writesBareType(node, context) ? classification : '';
}
