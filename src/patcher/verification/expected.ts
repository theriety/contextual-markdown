import { getChildren, isNode } from '#tree';

import { listContent } from '../layout';
import { getParentPath, lastTarget, offsetsOf, positionOf } from '../targets';
import { hasMetadata } from '../text';

import type { NodePath } from '#tree';

import type { MdcxNode } from '#types';

import type { ResolvedEdit } from '../plan';
import type { Splice } from '../types';

/** one child a parent is expected to hold after its edits */
export type Slot =
  /** an original child the batch keeps */
  | {
      readonly kind: 'kept';
      readonly node: MdcxNode<string>;
      readonly path: NodePath;
    }
  /** a node inserted as node content */
  | { readonly kind: 'inserted'; readonly node: MdcxNode<string> }
  /** a node inserted as source text, whose shape is the source's own */
  | { readonly kind: 'source'; readonly text: string };

/** content inserted at one gap between original children */
interface Insertion {
  /** gap before the original child of this position, or after the last one */
  readonly gap: number;
  /** order among insertions at one gap, following their source order */
  readonly rank: number;
  readonly slots: readonly Slot[];
}

/** the text edits splicing source inside one phrasing parent */
export interface TextEdits {
  /** the original source */
  readonly source: string;
  /** splices of the text edits inside the parent */
  readonly splices: readonly Splice[];
  /** checks whether a structural or attribute edit targets a node at or below a path */
  readonly isTargeted: (path: NodePath) => boolean;
}

/** a run of children that text splices reshape, with the source they span */
interface Reshaped {
  readonly first: number;
  readonly last: number;
  readonly start: number;
  readonly end: number;
}

/** a rule matching a run of the patched children */
export interface Rule {
  readonly min: number;
  readonly max: number;
  readonly accepts: (node: MdcxNode<string>) => boolean;
  /** expected child the rule stands for, if any */
  readonly slot?: Slot;
}

/** the patched children one rule matched */
export interface Run {
  readonly rule: Rule;
  readonly nodes: ReadonlyArray<MdcxNode<string>>;
}

/** insertions after a child precede insertions before the next one, then replacements */
const AFTER_RANK = 0;
const BEFORE_RANK = 1;
const REPLACE_RANK = 2;

/**
 * finds the parent whose children a structural edit changes
 * @param resolved structural edit with its targets
 * @returns the path of the parent
 */
export function getEditedParent(resolved: ResolvedEdit): NodePath {
  const { edit, targets } = resolved;
  const [first] = targets;
  const isChild =
    edit.action === 'insert' &&
    (edit.position === 'first' || edit.position === 'last');

  return isChild ? first.path : getParentPath(first.path);
}

/**
 * lists the children a parent should hold after its structural edits, in order
 * @param parent original parent and its path
 * @param parent.node original parent
 * @param parent.path structural path of the parent
 * @param edits structural edits of the parent's children
 * @returns the expected children
 */
export function expectChildren(
  parent: { readonly node: MdcxNode<string>; readonly path: NodePath },
  edits: readonly ResolvedEdit[],
): Slot[] {
  const children = getChildren(parent.node);
  const insertions = edits
    .flatMap((resolved) => listInsertions(resolved, children.length))
    .sort((left, right) => left.gap - right.gap || left.rank - right.rank);
  const removed = new Set(
    edits
      .filter(({ edit }) => edit.action !== 'insert')
      .flatMap(({ targets }) => targets.map(({ path }) => positionOf(path))),
  );

  return [...children, undefined].flatMap((child, gap): Slot[] => {
    const inserted = insertions
      .filter((insertion) => insertion.gap === gap)
      .flatMap(({ slots }) => slots);
    const path: NodePath = [...parent.path, 'children', gap];

    return child === undefined || removed.has(gap)
      ? inserted
      : [...inserted, { kind: 'kept', node: child, path }];
  });
}

/**
 * turns the children of a phrasing parent that text splices reshape into
 * the source the splices leave in their place: a splice may form or break
 * markup with any child it overlaps, but no other child
 * @param parent original phrasing parent and its path
 * @param parent.node original phrasing parent
 * @param parent.path structural path of the parent
 * @param slots expected children after the structural edits
 * @param texts the text edits inside the parent
 * @returns the expected children, or nothing when another edit targets a reshaped child
 */
export function reshapeChildren(
  parent: { readonly node: MdcxNode<string>; readonly path: NodePath },
  slots: readonly Slot[],
  texts: TextEdits,
): Slot[] | undefined {
  const children = getChildren(parent.node);
  const runs = texts.splices
    .map((splice) => findReshaped(children, splice))
    .filter((run) => run !== undefined)
    .toSorted((left, right) => left.first - right.first)
    .reduce<Reshaped[]>((merged, run) => {
      const previous = merged.at(-1);

      return previous !== undefined && run.first <= previous.last
        ? [
            ...merged.slice(0, -1),
            {
              first: previous.first,
              last: Math.max(previous.last, run.last),
              start: Math.min(previous.start, run.start),
              end: Math.max(previous.end, run.end),
            },
          ]
        : [...merged, run];
    }, []);
  const runOf = (slot: Slot): Reshaped | undefined =>
    slot.kind === 'kept'
      ? runs.find(
          ({ first, last }) =>
            first <= positionOf(slot.path) && positionOf(slot.path) <= last,
        )
      : undefined;

  const isReshaped = (slot: Slot): slot is Slot & { kind: 'kept' } =>
    runOf(slot) !== undefined;

  if (slots.some((slot) => isReshaped(slot) && texts.isTargeted(slot.path))) {
    return undefined;
  }

  return slots.flatMap((slot): Slot[] => {
    const run = runOf(slot);

    if (run === undefined) {
      return [slot];
    }

    return positionOf((slot as Slot & { kind: 'kept' }).path) === run.first
      ? [{ kind: 'source', text: readReshaped(texts, run) }]
      : [];
  });
}

/**
 * finds the children one text splice may reshape: every child it overlaps,
 * except a parent it lies within the content of, which keeps its markup
 * @param children children of the phrasing parent
 * @param splice text splice inside the parent
 * @returns the run of children and the source it spans with the splice, or nothing when it overlaps none
 */
function findReshaped(
  children: ReadonlyArray<MdcxNode<string>>,
  splice: Splice,
): Reshaped | undefined {
  const indexes = [...children.keys()].filter((index) => {
    const child = children[index]!;
    const { start, end } = offsetsOf(child.range);
    const content = getChildren(child);
    const isWithinContent =
      content.length > 0 &&
      splice.start >= offsetsOf(content[0]!.range).start &&
      splice.end <= offsetsOf(content.at(-1)!.range).end;

    return splice.start < end && splice.end > start && !isWithinContent;
  });
  const [first] = indexes;

  if (first === undefined) {
    return undefined;
  }

  const last = indexes.at(-1)!;

  return {
    first,
    last,
    start: Math.min(splice.start, offsetsOf(children[first]!.range).start),
    end: Math.max(splice.end, offsetsOf(children[last]!.range).end),
  };
}

/**
 * reads the source of reshaped children after the text splices inside it,
 * without the container prefixes the block parser strips from its lines
 * @param texts the text edits inside the parent
 * @param run reshaped children and the source they span
 * @returns the inline source the children become
 */
function readReshaped(texts: TextEdits, run: Reshaped): string {
  const { start, end } = run;

  return texts.splices
    .filter((splice) => splice.start >= start && splice.end <= end)
    .toSorted((left, right) => right.start - left.start)
    .reduce(
      (text, splice) =>
        `${text.slice(0, splice.start - start)}${splice.text}${text.slice(splice.end - start)}`,
      texts.source.slice(start, end),
    )
    .replaceAll(/(\r\n|\r|\n)[ \t>]*/g, (_, lineBreak: string) => lineBreak);
}

/**
 * matches the patched children against rules, each taking a run of them
 * @param rules rules in order
 * @param nodes patched children
 * @param from position of the first child left to match
 * @returns the run each rule matched, or nothing when the children do not match
 */
export function align(
  rules: readonly Rule[],
  nodes: ReadonlyArray<MdcxNode<string>>,
  from = 0,
): Run[] | undefined {
  const [rule, ...rest] = rules;

  if (rule === undefined) {
    return from === nodes.length ? [] : undefined;
  }

  const run = nodes.slice(from, from + rule.max);
  const accepted = run.findIndex((node) => !rule.accepts(node));
  const longest = accepted < 0 ? run.length : accepted;

  // try the shortest run first so later rules keep as many children as they need
  return Array.from(
    { length: Math.max(longest - rule.min + 1, 0) },
    (_, offset) => rule.min + offset,
  ).reduce<Run[] | undefined>(
    (found, count) =>
      found ??
      prepend(
        { rule, nodes: nodes.slice(from, from + count) },
        align(rest, nodes, from + count),
      ),
    undefined,
  );
}

/**
 * prefixes a run to the runs after it
 * @param run run of one rule
 * @param tail runs of the later rules, when they match
 * @returns every run, or nothing when the later rules do not match
 */
function prepend(run: Run, tail: Run[] | undefined): Run[] | undefined {
  return tail && [run, ...tail];
}

/**
 * lists the content one structural edit inserts and where
 * @param resolved structural edit with its targets
 * @param count number of the parent's original children
 * @returns the insertions, none for a removal
 */
function listInsertions(resolved: ResolvedEdit, count: number): Insertion[] {
  const { edit, targets } = resolved;
  const first = positionOf(targets[0].path);
  const last = positionOf(lastTarget(targets).path);

  switch (edit.action) {
    case 'replace':
      return [{ gap: first, rank: REPLACE_RANK, slots: toSlots(edit.content) }];
    case 'insert': {
      const slots = toSlots(edit.content);
      const gaps = {
        first: { gap: 0, rank: BEFORE_RANK },
        last: { gap: count, rank: AFTER_RANK },
        before: { gap: first, rank: BEFORE_RANK },
        after: { gap: last + 1, rank: AFTER_RANK },
      };

      return [{ ...gaps[edit.position], slots }];
    }
    default:
      return [];
  }
}

/**
 * lists the slots of inserted content
 * @param content source text or nodes
 * @returns one source slot for text, or one slot per node
 */
function toSlots(content: unknown): Slot[] {
  return typeof content === 'string'
    ? [{ kind: 'source', text: content }]
    : listContent(content)
        .filter((node) => isNode(node))
        .map((node) => ({ kind: 'inserted', node }));
}

/**
 * GFM pads a row with empty cells to its table's column count, so a row
 * that loses cells ends with as many new ones
 */
export const PADDING: Rule = {
  min: 0,
  max: Infinity,
  accepts: (node) =>
    node.type === 'tableCell' &&
    getChildren(node).length === 0 &&
    !hasMetadata(node),
};

/**
 * checks that a node written from source text holds all of it: GFM drops
 * the cells of a row past its table's columns
 * @param text patched source
 * @param node patched node written from source text, or holding a text edit
 * @returns whether nothing but the row's closing pipe follows its last cell
 */
export function isWhole(text: string, node: MdcxNode<string>): boolean {
  const last = getChildren(node).at(-1);

  return (
    node.type !== 'tableRow' ||
    last === undefined ||
    ['', '|'].includes(
      text.slice(offsetsOf(last.range).end, offsetsOf(node.range).end).trim(),
    )
  );
}
