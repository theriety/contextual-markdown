import { getChildren } from '#tree';
import { isRecord } from '#tree/validation/record';

import type { MdcxNode } from '#types';

import type { TextPattern, TextQuery } from './types';

/** one occurrence of a pattern in a text */
export interface Occurrence {
  /** offset of the first matched character */
  readonly start: number;
  /** offset after the last matched character */
  readonly end: number;
  /** index of the pattern that matched, among the patterns given */
  readonly term: number;
}

/** finds the occurrences of compiled patterns in a text */
export type TextFinder = (text: string) => Occurrence[];

/** a node holding part of a block's own text */
export interface TextLeaf {
  /** text, code span or other leaf node */
  readonly node: MdcxNode<string>;
  /** offset of the leaf's text in the block's own text */
  readonly start: number;
}

/** the text a block holds itself, not through nested blocks */
export interface OwnText {
  /** text in reading order; a hard break reads as a line break */
  readonly text: string;
  /** leaves holding the text, in order */
  readonly leaves: readonly TextLeaf[];
}

/** blocks whose children are their own text */
const TEXT_BLOCK_TYPES = new Set(['paragraph', 'heading', 'tableCell']);

/** blocks whose value is their own text */
const LITERAL_BLOCK_TYPES = new Set(['code', 'math']);

/** leaves whose value is text */
const LEAF_TYPES = new Set(['text', 'inlineCode', 'inlineMath']);

/** fields a text query may carry */
const TEXT_QUERY_FIELDS = new Set(['pattern', 'ignoreCase', 'wholeWord']);

/**
 * checks whether a node is a block whose children are its own text
 * @param node node to check
 * @returns whether the node is a paragraph, heading or table cell
 */
export function isTextBlock(node: MdcxNode<string>): boolean {
  return (
    node.form !== 'inline' &&
    TEXT_BLOCK_TYPES.has(node.type) &&
    'children' in node
  );
}

/**
 * checks whether a phrasing node holds text as its value
 * @param node phrasing node
 * @returns whether the node is text, a code span or inline math
 */
export function isTextLeaf(
  node: MdcxNode<string>,
): node is Extract<MdcxNode<string>, { value: string }> {
  return LEAF_TYPES.has(node.type) && 'value' in node;
}

/**
 * reads the text a node holds itself
 * @param node node to read
 * @returns the text and its leaves, or undefined for a node that holds no text of its own
 */
export function readOwnText(node: MdcxNode<string>): OwnText | undefined {
  if (
    node.form !== 'inline' &&
    LITERAL_BLOCK_TYPES.has(node.type) &&
    'value' in node
  ) {
    return { text: node.value, leaves: [] };
  }

  if (!isTextBlock(node)) {
    return undefined;
  }

  const leaves: TextLeaf[] = [];
  let text = '';

  /**
   * appends the text of phrasing nodes in reading order
   * @param nodes phrasing nodes
   */
  const read = (nodes: ReadonlyArray<MdcxNode<string>>): void => {
    for (const child of nodes) {
      if (isTextLeaf(child)) {
        leaves.push({ node: child, start: text.length });
        text += child.value;
      } else if (child.type === 'break') {
        text += '\n';
      } else {
        read(getChildren(child));
      }
    }
  };

  read(getChildren(node));

  return { text, leaves };
}

/**
 * compiles a text pattern into a finder
 * @param query pattern, or pattern with options
 * @returns a finder of non-overlapping occurrences in text order
 */
export function compileText(query: TextPattern | TextQuery): TextFinder {
  const {
    pattern,
    ignoreCase,
    wholeWord = false,
  } = isTextQuery(query) ? query : { pattern: query };
  const expressions = (
    typeof pattern === 'string' || pattern instanceof RegExp
      ? [pattern]
      : pattern
  ).map((term) => toExpression(term, ignoreCase, wholeWord));

  return (text) => {
    const found = expressions
      .flatMap((expression, term) =>
        [...text.matchAll(expression)].map(
          (match): Occurrence => ({
            start: match.index,
            end: match.index + match[0].length,
            term,
          }),
        ),
      )
      .filter(({ start, end }) => end > start)
      .sort(
        (left, right) => left.start - right.start || left.term - right.term,
      );

    return found.reduce<Occurrence[]>(
      (kept, occurrence) =>
        occurrence.start < (kept.at(-1)?.end ?? 0)
          ? kept
          : [...kept, occurrence],
      [],
    );
  };
}

/**
 * checks the runtime shape of a text criterion
 * @param value value to check
 * @returns whether the value is a pattern or a pattern with known, well-typed options
 */
export function isTextCriterion(value: unknown): boolean {
  return !isRecord(value) || value instanceof RegExp
    ? isPattern(value)
    : Object.keys(value).every((key) => TEXT_QUERY_FIELDS.has(key)) &&
        isPattern(value.pattern) &&
        ['undefined', 'boolean'].includes(typeof value.ignoreCase) &&
        ['undefined', 'boolean'].includes(typeof value.wholeWord);
}

/**
 * checks a text pattern
 * @param value value to check
 * @returns whether the value is a nonempty string, a regular expression, or a nonempty list of these
 */
function isPattern(value: unknown): boolean {
  const isTerm = (term: unknown): boolean =>
    (typeof term === 'string' && term !== '') || term instanceof RegExp;

  return Array.isArray(value)
    ? value.length > 0 && value.every(isTerm)
    : isTerm(value);
}

/**
 * tells a pattern with options from a bare pattern
 * @param query text criterion
 * @returns whether the criterion carries options
 */
function isTextQuery(query: TextPattern | TextQuery): query is TextQuery {
  return (
    typeof query === 'object' &&
    !(query instanceof RegExp) &&
    !Array.isArray(query)
  );
}

/**
 * builds the global expression for one term
 * @param term string matched literally, any whitespace run matching any other, or a regular expression
 * @param ignoreCase case option; strings ignore case unless it is false
 * @param wholeWord whether a match must not touch a word character on either side
 * @returns a global expression
 */
function toExpression(
  term: string | RegExp,
  ignoreCase: boolean | undefined,
  wholeWord: boolean,
): RegExp {
  const source =
    typeof term === 'string'
      ? term
          .split(/\s+/u)
          .map((word) =>
            word.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`),
          )
          .join(String.raw`\s+`)
      : term.source;
  const ownFlags =
    typeof term === 'string' ? 'u' : term.flags.replaceAll(/[gy]/gu, '');
  const isCaseless =
    ignoreCase ?? (typeof term === 'string' || ownFlags.includes('i'));
  const flags = `${ownFlags.replace('i', '')}${isCaseless ? 'i' : ''}g`;
  const word = /[uv]/u.test(flags) ? String.raw`[\p{L}\p{N}_]` : String.raw`\w`;

  return new RegExp(
    wholeWord ? `(?<!${word})(?:${source})(?!${word})` : source,
    flags,
  );
}
