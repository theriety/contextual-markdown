import { isDeepStrictEqual } from 'node:util';

import { hash } from '#hash';

import { getChildren } from '#tree';

import { PatchError } from './errors';
import { getLayout } from './layout';
import { measureContent } from './replacement';
import { isPaddingCell, locateNode, offsetsOf } from './targets';
import { isPlainText, isSameText, isSameValue } from './text';
import {
  align,
  expectChildren,
  getEditedParent,
  isWhole,
  PADDING,
  reshapeChildren,
} from './verification/expected';

import type { NodePath } from '#tree';

import type { MdcxNode, MdcxRoot } from '#types';

import type { AttributeChange } from './mapping';
import type { AttributeGroup, Plan, ResolvedEdit } from './plan';
import type { PatchSource, PlannedSplice, ReplaceTextEdit } from './types';
import type { Rule, Slot } from './verification/expected';

/** the batch indexed by the places it edits */
interface Context {
  /** structural edits by the path of the parent whose children they change */
  readonly structural: ReadonlyMap<string, readonly ResolvedEdit[]>;
  /** attribute changes by the path of their node */
  readonly attributes: ReadonlyMap<string, AttributeGroup>;
  /** paths every edit changes at or below, with the edit positions */
  readonly sites: ReadonlyArray<{ path: NodePath; index: number }>;
  /** splices of text edits, which may change any node around them, with their search and replacement */
  readonly texts: ReadonlyArray<
    PlannedSplice & Pick<ReplaceTextEdit, 'search' | 'replacement'>
  >;
  /** the original source */
  readonly source: string;
  /** the patched source */
  readonly text: string;
  /** parses inserted inline source as it reads in the document */
  readonly readInline: PatchSource['readInline'];
  /** measures where a node's content is written in the original source */
  readonly measure: (path: NodePath) => { start: number; end: number };
}

/** an original node with its structural path */
interface Original {
  readonly node: MdcxNode<string>;
  readonly path: NodePath;
}

/**
 * checks that the patched tree holds exactly what the edits asked for: each
 * edited parent's children, matched by position, are its kept children,
 * unchanged unless edited within, followed or preceded by the inserted
 * content, and each edited node takes its requested attributes
 * @param source parsed original source of the batch
 * @param plan resolved edits and their splices
 * @param result the patched source and its parsed document
 * @param result.text patched source
 * @param result.root parsed patched document
 * @throws {PatchError} `invalid-result` when the patched source parses differently
 */
export function verify(
  source: PatchSource,
  plan: Plan,
  result: { readonly text: string; readonly root: MdcxRoot<string> },
): void {
  const patched = result.root;
  const context: Context = {
    source: source.text,
    text: result.text,
    readInline: source.readInline,
    measure: (path) => measureContent(source, locateNode(source, path)),
    structural: new Map(
      Map.groupBy(plan.structural, (resolved) =>
        keyOf(getEditedParent(resolved)),
      ),
    ),
    attributes: new Map(
      plan.attributes.map((group) => [keyOf(group.target.path), group]),
    ),
    sites: [
      ...plan.structural.map((resolved) => ({
        path: getEditedParent(resolved),
        index: resolved.index,
      })),
      ...[...plan.texts, ...plan.attributes.map(asResolved)].map(
        ({ index, targets }) => ({ path: targets[0].path, index }),
      ),
    ],
    texts: plan.texts.flatMap(({ index, edit: { search, replacement } }) =>
      plan.splices
        .filter(({ edit }) => edit === index)
        .map((splice) => ({ ...splice, search, replacement })),
    ),
  };
  const original = { node: source.root, path: [] };

  if (!accepts(context, original, patched)) {
    throw invalid(context, original);
  }

  verifyChildren(context, original, patched);
}

/**
 * checks the children of a node edited at or below it, and recurses into
 * every kept child that is itself edited within
 * @param context indexed batch
 * @param original original node and its path, edited at or below it
 * @param patched the node in the patched tree
 */
function verifyChildren(
  context: Context,
  original: Original,
  patched: MdcxNode<string>,
): void {
  const slots = slotsOf(context, original);
  const [first] = getChildren(original.node);
  const isPhrasing = first !== undefined && getLayout(first) === 'phrasing';

  // a text edit may write a cell separator; the row must keep every cell
  if (hasTextEdit(context, original.node) && !isWhole(context.text, patched)) {
    throw invalid(context, original);
  }

  if (
    isPhrasing &&
    !isSameText(original, patched, {
      slotsOf: (parent) => slotsOf(context, parent),
      readInline: context.readInline,
    })
  ) {
    throw invalid(context, original);
  }

  // a padding cell has no source, so the patched row pads itself anew
  const expected = slots.filter((slot) =>
    isPhrasing
      ? isDecorated(context, slot)
      : slot.kind !== 'kept' || !isPaddingCell(slot.node, original.node),
  );
  const actual = getChildren(patched).filter(
    (node) => !isPhrasing || !isPlainText(node),
  );
  const rules = [
    ...expected.map((slot) => toRule(context, slot, isPhrasing)),
    ...(original.node.type === 'tableRow' ? [PADDING] : []),
  ];
  const runs = align(rules, actual);

  if (runs === undefined) {
    throw invalid(context, original);
  }

  for (const { rule, nodes } of runs) {
    const { slot } = rule;

    if (slot?.kind === 'kept' && isEdited(context, slot)) {
      nodes.forEach((node) => verifyChildren(context, slot, node));
    }
  }
}

/**
 * lists the children a node should hold after the batch: phrasing that a
 * text splice overlaps reads as the source the splice leaves
 * @param context indexed batch
 * @param original original node and its path
 * @returns the expected children
 * @throws {PatchError} `invalid-result` when another edit targets a child a text splice reshapes
 */
function slotsOf(context: Context, original: Original): Slot[] {
  const slots = expectChildren(
    original,
    context.structural.get(keyOf(original.path)) ?? [],
  );
  const [first] = getChildren(original.node);

  if (first === undefined || getLayout(first) !== 'phrasing') {
    return slots;
  }

  const reshaped = reshapeChildren(original, slots, {
    source: context.source,
    splices: context.texts.filter((splice) => isInside(splice, original.node)),
    isTargeted: (path) =>
      [...context.structural.values()].some((edits) =>
        edits.some(({ targets }) =>
          targets.some((target) => isWithin(target.path, path)),
        ),
      ) || hasAttributeEdit(context, path),
  });

  if (reshaped === undefined) {
    throw invalid(context, original);
  }

  return reshaped;
}

/**
 * turns an expected child into the rule its patched counterpart must meet
 * @param context indexed batch
 * @param slot expected child
 * @param isPhrasing whether the children are phrasing, where source text may form any number of nodes
 * @returns how many patched children the slot takes and which it accepts
 */
function toRule(context: Context, slot: Slot, isPhrasing: boolean): Rule {
  switch (slot.kind) {
    case 'kept':
      return {
        min: 1,
        max: 1,
        accepts: (node) => accepts(context, slot, node),
        slot,
      };
    case 'inserted':
      return {
        min: 1,
        max: 1,
        accepts: (node) => hash(node) === hash(slot.node),
      };
    default:
      return isPhrasing
        ? { min: 0, max: Infinity, accepts: () => true }
        : { min: 1, max: 1, accepts: (node) => isWhole(context.text, node) };
  }
}

/**
 * checks one kept node against its patched counterpart: equal in meaning when
 * nothing edits within it, otherwise equal in type and metadata, with any
 * requested attributes applied
 * @param context indexed batch
 * @param original original node and its path
 * @param patched candidate node of the patched tree
 * @returns whether the candidate is the node
 */
function accepts(
  context: Context,
  original: Original,
  patched: MdcxNode<string>,
): boolean {
  const group = context.attributes.get(keyOf(original.path));
  const attributes = expectAttributes(context, original);

  if (!isEdited(context, original, group?.index)) {
    const expected = { ...original.node, attributes };

    return hash(expected) === hash(patched);
  }

  // whether a list or item is loose may change only with its children
  return (
    isDeepStrictEqual(describe(patched, isRestructured(context, original)), {
      ...describe(original.node, isRestructured(context, original)),
      attributes,
    }) &&
    (original.node.type !== 'code' ||
      isSameValue(
        {
          original: (original.node as { value: string }).value,
          patched: (patched as { value: string }).value,
        },
        { text: context.source, ...context.measure(original.path) },
        context.texts.filter((splice) => isInside(splice, original.node)),
      ))
  );
}

/**
 * reads what identifies a node apart from its children
 * @param node node to read
 * @param isRespread whether an edit of its children may change whether a list or item is loose
 * @returns its type, namespace, reference, attributes and, unless respread, looseness
 */
function describe(
  node: MdcxNode<string>,
  isRespread: boolean,
): Record<string, unknown> {
  return {
    type: node.type,
    kind: node.kind ?? 'common',
    ref: node.ref,
    attributes: node.attributes ?? {},
    isSpread: !isRespread && 'spread' in node && node.spread === true,
  };
}

/**
 * checks whether a structural edit changes a node's children, or for a list
 * its items' children, which decide whether it is loose
 * @param context indexed batch
 * @param original original node and its path
 * @returns whether the node's looseness may change
 */
function isRestructured(context: Context, original: Original): boolean {
  const paths: NodePath[] = [
    original.path,
    ...(original.node.type === 'list'
      ? getChildren(original.node).map(
          (_, index): NodePath => [...original.path, 'children', index],
        )
      : []),
  ];

  return paths.some((path) => context.structural.has(keyOf(path)));
}

/**
 * applies a node's requested attribute changes in batch order
 * @param context indexed batch
 * @param original original node and its path
 * @returns the attributes the node should carry after the batch
 */
function expectAttributes(
  context: Context,
  original: Original,
): Record<string, unknown> {
  const changes: readonly AttributeChange[] =
    context.attributes.get(keyOf(original.path))?.changes ?? [];

  return Object.fromEntries(
    changes.reduce<Array<readonly [string, unknown]>>(
      (entries, change) => [
        ...entries.filter(([key]) => key !== change.key),
        ...('value' in change ? [[change.key, change.value] as const] : []),
      ],
      Object.entries(original.node.attributes ?? {}),
    ),
  );
}

/**
 * checks whether an edit other than the excepted one changes a node or
 * anything below it
 * @param context indexed batch
 * @param original original node and its path
 * @param except position of an edit that does not count
 * @returns whether the node's content may differ from the original
 */
function isEdited(
  context: Context,
  original: Original,
  except?: number,
): boolean {
  return (
    context.sites.some(
      ({ path, index }) => index !== except && isWithin(path, original.path),
    ) || hasTextEdit(context, original.node, except)
  );
}

/**
 * checks whether a text edit splices source within a node
 * @param context indexed batch
 * @param node original node
 * @param except position of an edit that does not count
 * @returns whether a text splice lies inside the node's extent
 */
function hasTextEdit(
  context: Context,
  node: MdcxNode<string>,
  except?: number,
): boolean {
  return context.texts.some(
    (splice) => splice.edit !== except && isInside(splice, node),
  );
}

/**
 * checks whether a splice lies inside a node's extent
 * @param splice planned splice
 * @param node original node
 * @returns whether the splice starts and ends within the node
 */
function isInside(splice: PlannedSplice, node: MdcxNode<string>): boolean {
  const { start, end } = offsetsOf(node.range);

  return splice.start >= start && splice.end <= end;
}

/**
 * checks whether an attribute edit targets a node below a path
 * @param context indexed batch
 * @param path structural path
 * @returns whether an attribute target lies below it
 */
function hasAttributeEdit(context: Context, path: NodePath): boolean {
  return [...context.attributes.values()].some(({ target }) =>
    isWithin(target.path, path),
  );
}

/**
 * checks whether an expected phrasing child is matched by position: plain
 * text merges with its neighbours, so only children that keep or gain
 * metadata are
 * @param context indexed batch
 * @param slot expected child
 * @returns whether the slot is kept in the phrasing comparison
 */
function isDecorated(context: Context, slot: Slot): boolean {
  switch (slot.kind) {
    case 'source':
      return true;
    case 'inserted':
      return !isPlainText(slot.node);
    default:
      return !isPlainText({
        ...slot.node,
        attributes: expectAttributes(context, slot),
      });
  }
}

/**
 * views an attribute group as an edit of its single target
 * @param group attribute changes of one node
 * @returns the group's position and target
 */
function asResolved(
  group: AttributeGroup,
): Pick<ResolvedEdit, 'index' | 'targets'> {
  return { index: group.index, targets: [group.target] };
}

/**
 * checks whether a path lies at or below another
 * @param path path to check
 * @param ancestor enclosing path
 * @returns whether the path starts with the ancestor path
 */
function isWithin(path: NodePath, ancestor: NodePath): boolean {
  return ancestor.every((segment, position) => path[position] === segment);
}

/**
 * keys a structural path
 * @param path structural path
 * @returns a string equal for equal paths
 */
function keyOf(path: NodePath): string {
  return JSON.stringify(path);
}

/**
 * builds the failure of a patch whose result does not hold its edits, blamed
 * on the first edit at or below the node or splicing text inside it; the
 * root holds every edit, and a child is only checked when an edit lies at
 * or below it, so an edit is always found
 * @param context indexed batch
 * @param original node whose patched form differs
 * @returns the error
 */
function invalid(context: Context, original: Original): PatchError {
  const [index] = [
    ...context.sites
      .filter(({ path }) => isWithin(path, original.path))
      .map(({ index }) => index),
    ...context.texts
      .filter((splice) => isInside(splice, original.node))
      .map(({ edit }) => edit),
  ].toSorted((left, right) => left - right);

  return new PatchError(
    'invalid-result',
    `The patched ${original.node.type} parses differently from the edits requested.`,
    index,
  );
}
