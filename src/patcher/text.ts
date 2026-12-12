import { getChildren } from '#tree';

import { findLineEnd, skipLineBreak } from './lines';

import type { NodePath } from '#tree';

import type { MdcxNode } from '#types';

import type { ReplaceTextEdit, Splice } from './types';
import type { Slot } from './verification/expected';

/** an original node with its structural path */
interface Original {
  readonly node: MdcxNode<string>;
  readonly path: NodePath;
}

/** a node read for its metadata */
interface Described {
  readonly type: string;
  readonly kind?: string;
  readonly ref?: string;
  readonly attributes?: object;
}

/** how the batch changed the original tree */
export interface TextLookup {
  /** lists the children a parent should hold after the batch */
  readonly slotsOf: (parent: Original) => readonly Slot[];
  /** parses inserted inline source as it reads in the document */
  readonly readInline: (fragment: string) => ReadonlyArray<MdcxNode<string>>;
}

/**
 * checks that phrasing reads as the kept and inserted content in order, so
 * inserted source cannot absorb a neighbour's text into new markup; text is
 * compared as the parser leaves it: runs of whitespace count as one space,
 * since a removal takes one of two spaces, and the edges are trimmed, since a
 * block drops the whitespace an edit leaves at its start or end
 * @param original original parent and its path
 * @param patched the parent in the patched tree
 * @param lookup the batch's structural edits and inline parser
 * @returns whether the text of the patched parent is the expected text
 */
export function isSameText(
  original: Original,
  patched: MdcxNode<string>,
  lookup: TextLookup,
): boolean {
  const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim();

  return (
    normalize(expectText(original, lookup)) === normalize(readText(patched))
  );
}

/**
 * reads the text a node should show after the batch's structural edits
 * @param original original node and its path
 * @param lookup the batch's structural edits and inline parser
 * @returns the kept text with the inserted content's text in place
 */
function expectText(original: Original, lookup: TextLookup): string {
  const readSlot = (slot: Slot): string => {
    switch (slot.kind) {
      case 'kept':
        return expectText(slot, lookup);
      case 'source':
        return lookup.readInline(slot.text).map(readText).join('');
      default:
        return readText(slot.node);
    }
  };

  return 'value' in original.node || original.node.type === 'break'
    ? readText(original.node)
    : lookup.slotsOf(original).map(readSlot).join('');
}

/**
 * reads the text a node shows
 * @param node a literal, a hard break or a parent of phrasing
 * @returns the literal's value, a line break for a hard break, or its children's text joined in order
 */
function readText(node: MdcxNode<string>): string {
  if (node.type === 'break') {
    return '\n';
  }

  return 'value' in node && typeof node.value === 'string'
    ? node.value
    : getChildren(node).map(readText).join('');
}

/** a line of a code block's source and the value line it reads as */
interface ValueLine {
  /** offset after the source line within the value's source */
  readonly end: number;
  /** offset after the value line within the value */
  readonly offset: number;
  /** length of the end the two lines share; a tab the prefix partly consumes reads as spaces before it */
  readonly shared: number;
}

/**
 * checks that a code block holds its original value with the text edits
 * inside it applied: each splice maps from the source into the value, whose
 * lines end as their source lines do, and writes its requested replacement
 * there, so no edit may change how the rest of the value reads
 * @param values the block's original and patched values
 * @param values.original the value the original source holds
 * @param values.patched value of the patched block
 * @param source where the original value is written
 * @param source.text complete source
 * @param source.start offset of the value's first line
 * @param source.end offset after the value's last line
 * @param edits text splices inside the block, with their requested replacements
 * @returns whether the patched value is the expected one
 */
export function isSameValue(
  values: { readonly original: string; readonly patched: string },
  source: {
    readonly text: string;
    readonly start: number;
    readonly end: number;
  },
  edits: ReadonlyArray<
    Pick<Splice, 'start' | 'end'> & Pick<ReplaceTextEdit, 'replacement'>
  >,
): boolean {
  const { original: value, patched } = values;
  const written = source.text.slice(source.start, source.end);
  // a value ending its source's last line ends with that line's break
  const suffix = /[\n\r]$/.test(written) ? '\n' : '';
  const mapped = `${value}${suffix}`.split('\n').reduce<{
    lines: readonly ValueLine[];
    cursor: number;
    offset: number;
  }>(
    ({ lines, cursor, offset }, line) => {
      const end = findLineEnd(written, cursor);
      const shared = measureSharedEnd(written.slice(cursor, end), line);

      return {
        lines: [...lines, { end, offset: offset + line.length, shared }],
        cursor: skipLineBreak(written, end),
        offset: offset + line.length + 1,
      };
    },
    { lines: [], cursor: 0, offset: 0 },
  );
  // a source offset maps back from its line's end, and its prefix to where the shared end starts
  const toValue = (offset: number): number =>
    mapped.lines.reduceRight(
      (found, line) =>
        offset - source.start <= line.end
          ? line.offset -
            Math.min(line.end - offset + source.start, line.shared)
          : found,
      0,
    );
  const expected = edits
    .toSorted((left, right) => right.start - left.start)
    .reduce(
      (text, { start, end, replacement }) =>
        `${text.slice(0, toValue(start))}${replacement.split(/\r\n|\r|\n/).join('\n')}${text.slice(toValue(end))}`,
      `${value}${suffix}`,
    );

  return mapped.cursor === written.length && expected === `${patched}${suffix}`;
}

/**
 * measures the end two lines share, reading a written NUL as the parser
 * does, as U+FFFD
 * @param written source line
 * @param read value line
 * @returns the length of their longest common suffix
 */
function measureSharedEnd(written: string, read: string): number {
  let shared = 0;

  while (
    shared < Math.min(written.length, read.length) &&
    written.at(-1 - shared)?.replace('\0', '\u{FFFD}') === read.at(-1 - shared)
  ) {
    shared += 1;
  }

  return shared;
}

/**
 * checks whether a node is text without any metadata
 * @param node phrasing node
 * @returns whether it merges with adjacent plain text
 */
export function isPlainText(node: Described): boolean {
  return node.type === 'text' && !hasMetadata(node);
}

/**
 * checks whether a node carries an application namespace, a reference or attributes
 * @param node node to check
 * @param node.kind namespace, `common` when absent
 * @param node.ref occurrence reference
 * @param node.attributes key-value metadata
 * @returns whether any of them is written
 */
export function hasMetadata(node: Described): boolean {
  return (
    (node.kind ?? 'common') !== 'common' ||
    node.ref !== undefined ||
    Object.keys(node.attributes ?? {}).length > 0
  );
}
