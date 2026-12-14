import { stringifyAnnotationMapping } from '#parser/annotation';
import { writeFlow } from '#stringifier/block';
import { createWriterContext } from '#stringifier/context';

import { getChildren, isNode, isPhrasing, validateTree } from '#tree';

import type { WriterContext } from '#stringifier/types';

import type { MdcxNode, NodeShape } from '#types';

import type { PatchContent } from './types';

/** how siblings of a node are laid out in the source */
export type Layout = 'flow' | 'item' | 'row' | 'cell' | 'phrasing';

/** where rendered content goes */
export interface Place {
  /** how the content's siblings are laid out */
  readonly layout: Layout;
  /** line break written in the source */
  readonly newline: string;
  /** list marker of the neighbouring item, such as `-` or `3.`, for item content; empty elsewhere */
  readonly marker: string;
  /** identifiers the document defines, which written references may use */
  readonly definitions: ReadonlySet<string>;
  /** delimiters of the neighbouring lists and emphases the content must not repeat, or they would join */
  readonly taken: ReadonlySet<string>;
}

/** list marker of a stringified bullet item */
const BULLET = '- ';

/**
 * checks that patch content is source text, one node, or a list of nodes,
 * each with the shape `stringify` accepts
 * @param value content of an edit
 * @returns whether the content can be written
 */
export function isPatchContent(value: unknown): value is PatchContent {
  return (
    typeof value === 'string' ||
    listContent(value).every((node) => isNode(node))
  );
}

/**
 * lists the nodes of node content
 * @param content one node or a list of nodes
 * @returns the nodes
 */
export function listContent(content: unknown): readonly unknown[] {
  return Array.isArray(content) ? content : [content];
}

/**
 * writes content as source text
 * @param content source text or nodes
 * @param place layout, line break and list marker of the content's place
 * @returns the content source before indentation
 */
export function render(content: PatchContent, place: Place): string {
  const separator = {
    flow: '\n\n',
    item: '\n',
    row: '\n',
    cell: ' | ',
    phrasing: '',
  }[place.layout];
  const text =
    typeof content === 'string'
      ? content
      : listContent(content)
          .filter((node) => isNode(node))
          .map((node) => avoidDelimiter(renderNode(node, place), node, place))
          .join(separator)
          // a blank line inside a written body keeps no indentation, but
          // spaces alone between inline nodes are content
          .replace(place.layout === 'phrasing' ? /^$/ : /^[ \t]+$/gm, '');

  return text.replace(/\r\n|\r|\n/g, () => place.newline);
}

/**
 * writes one node; only application nodes carry their classification, so
 * nodes of the common namespace keep their plain source form
 * @param node node to write
 * @param place layout and list marker of the node's place
 * @returns the node source
 */
function renderNode(node: MdcxNode<string>, place: Place): string {
  const context: WriterContext = {
    ...createWriterContext({
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    }),
    definitions: place.definitions,
    isClassified: (kind) => kind !== 'common',
  };
  const write = (children: readonly NodeShape[]): string => {
    const root = { type: 'root', children };
    validateTree(root);

    return writeFlow(root.children, context);
  };
  const writePhrasing = (children: readonly NodeShape[]): string => {
    const paragraph = { type: 'paragraph', children };

    return write([paragraph]);
  };
  // a one-item list is as loose as its item
  const list = {
    type: 'list',
    spread: 'spread' in node ? node.spread : undefined,
    children: [node],
  };

  switch (place.layout) {
    case 'item':
      return setMarker(write([list]), place.marker);
    case 'row':
      return `${writeStructuralHeader(node, 'row')}| ${getChildren(node)
        .map((cell) => renderNode(cell, { ...place, layout: 'cell' }))
        .join(' | ')} |`;
    case 'cell': {
      const header = writeStructuralHeader(node, 'cell');
      const children = getChildren(node);
      // an empty cell is written as nothing between its pipes; a leading
      // `#` opens no heading in a cell, and reads as a reference only after
      // an annotation
      const written = children.length === 0 ? '' : writePhrasing(children);
      const text = header === '' ? written.replace(/^\\#/, '#') : written;

      return header === '' ? text : `${header}${text} ;;`;
    }
    case 'phrasing':
      return writePhrasing([node]);
    default:
      return write([node]);
  }
}

/**
 * rewrites a written list or emphasis with another delimiter when its
 * neighbour uses the same one, as `stringify` does between siblings: two
 * lists of one bullet would read as one list, and `*b**c*` as one emphasis
 * @param text written node
 * @param node list, emphasis or strong the text writes
 * @param place the content's place and its neighbours' delimiters
 * @returns the node, written with a delimiter its neighbours do not use
 */
function avoidDelimiter(
  text: string,
  node: MdcxNode<string>,
  place: Place,
): string {
  const { taken } = place;

  if (node.type === 'list') {
    // stringify writes the first of these; the others are its fallbacks
    const [delimiter, ...others]: [string, ...string[]] =
      'ordered' in node && node.ordered === true ? ['.', ')'] : ['-', '+', '*'];
    const other = others.find((choice) => !taken.has(choice));

    return taken.has(delimiter) && other !== undefined
      ? text.replace(
          new RegExp(`^(\\d*)\\${delimiter}(?=[ \\t]|$)`, 'gm'),
          (_, digits: string) => `${digits}${other}`,
        )
      : text;
  }

  // stringify writes emphasis and strong with `*`; an annotated one is
  // written as a span such as `:[*x*]{ k: 1 }`, which cannot join a neighbour
  const width = { emphasis: 1, strong: 2 }[node.type] ?? 0;
  const run = '*'.repeat(width);
  const isNative = text.startsWith(run) && text.endsWith(run);

  return width === 0 || !taken.has('*') || !isNative
    ? text
    : `${'_'.repeat(width)}${text.slice(width, -width)}${'_'.repeat(width)}`;
}

/**
 * replaces the bullet of a written list item with the marker of its new list
 * @param text item written as a bullet list of one item
 * @param marker marker of the neighbouring item
 * @returns the item with the marker, its continuation lines aligned to it
 */
function setMarker(text: string, marker: string): string {
  const lines = text.split('\n');
  const index = lines.findIndex((line) => line.startsWith(BULLET));

  const padding = ' '.repeat(marker.length + 1);

  return lines
    .map((line, position) => {
      if (position < index) {
        return line;
      }

      const body = line.slice(BULLET.length);

      if (position === index) {
        return `${marker} ${body}`;
      }

      return body === '' ? '' : `${padding}${body}`;
    })
    .join('\n');
}

/**
 * writes the one-line annotation a table row or cell needs for its own metadata
 * @param node row or cell
 * @param type structural selector of the node
 * @returns `:: ` header followed by a space, or nothing when the node has no metadata
 */
function writeStructuralHeader(
  node: MdcxNode<string>,
  type: 'row' | 'cell',
): string {
  const { kind = 'common', attributes = {}, ref } = node;
  const parts = [
    kind === 'common' ? '' : `${kind}:${type}`,
    Object.keys(attributes).length === 0
      ? ''
      : stringifyAnnotationMapping(attributes),
    ref === undefined ? '' : `#${ref}`,
  ].filter((part) => part !== '');

  return parts.length === 0 ? '' : `:: ${parts.join(' ')} `;
}

/**
 * classifies how a node's siblings are laid out
 * @param node node whose siblings share its layout
 * @returns whether siblings sit in a flow, a list, a table row, a row's cells or a line of text
 */
export function getLayout(node: MdcxNode<string>): Layout {
  switch (node.type) {
    case 'listItem':
      return 'item';
    case 'tableRow':
      return 'row';
    case 'tableCell':
      return 'cell';
    default:
      return isPhrasing(node) ? 'phrasing' : 'flow';
  }
}
