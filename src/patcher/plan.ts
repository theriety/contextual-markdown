import { editAttributes } from './attributes';
import { checkEdit } from './edits';
import { attribute, PatchError } from './errors';
import { insertNodes, replaceNodes } from './nodes';
import { planRemovals } from './removal/placement';
import { fitRemovals, mergeRemovals } from './removal/runs';
import { replaceText } from './replacement';
import { resolveSingleTarget, resolveTarget } from './targets';
import { getEditedParent } from './verification/expected';

import type { AttributeChange } from './mapping';
import type {
  DeleteAttributeEdit,
  InsertEdit,
  PatchEdit,
  PatchSource,
  PlannedSplice,
  PlanningSource,
  ReplaceEdit,
  ReplaceTextEdit,
  SetAttributeEdit,
  Splice,
  TargetNode,
  TargetRun,
} from './types';

/** an edit with the nodes its target names */
export interface ResolvedEdit<E extends PatchEdit = PatchEdit> {
  /** position of the edit within the batch */
  readonly index: number;
  readonly edit: E;
  /** the target nodes, one sibling run in document order */
  readonly targets: TargetRun;
}

/** the attribute changes of one node, written into its mapping together */
export interface AttributeGroup {
  /** position of the group's first edit within the batch */
  readonly index: number;
  readonly target: TargetNode;
  readonly changes: readonly AttributeChange[];
}

/** every edit of a batch, resolved and turned into splices */
export interface Plan {
  /** removals, with touching runs of one parent merged, plus replacements and insertions */
  readonly structural: readonly ResolvedEdit[];
  readonly texts: ReadonlyArray<ResolvedEdit<ReplaceTextEdit>>;
  readonly attributes: readonly AttributeGroup[];
  readonly splices: readonly PlannedSplice[];
}

/** an edit placing new nodes: a replacement or an insertion */
export type PlacingEdit = ReplaceEdit | InsertEdit;

/** an attribute edit with its single target */
type AttributeEdit = ResolvedEdit<SetAttributeEdit | DeleteAttributeEdit>;

/**
 * checks, resolves and plans every edit of a batch against the original source
 * @param source parsed original source
 * @param edits edits of the batch
 * @returns the resolved edits and their non-overlapping splices
 * @throws {TypeError} when the edits are not an array or one is malformed
 * @throws {PatchError} when an edit cannot be planned, or `overlap` when two edits touch overlapping source
 */
export function planPatch(source: PatchSource, edits: unknown): Plan {
  if (!Array.isArray(edits)) {
    throw new TypeError('Patch edits must be an array.');
  }

  const listed: readonly unknown[] = edits;
  const checked = listed.map((edit) => {
    checkEdit(edit);

    return edit;
  });
  const resolved = checked.map(
    (edit, index): ResolvedEdit =>
      attribute(index, () => ({ index, edit, targets: resolve(source, edit) })),
  );
  const others = resolved.filter(isPlacingEdit);
  const removals = mergeRemovals(
    source,
    resolved.filter(({ edit }) => edit.action === 'remove'),
    new Set(others.map((other) => JSON.stringify(getEditedParent(other)))),
  );
  // content beside a removed node may repeat its delimiters
  const removed = new Set(
    removals.flatMap(({ targets }) =>
      targets.map(({ path }) => JSON.stringify(path)),
    ),
  );
  const texts = resolved.filter(isTextEdit);
  const attributes = groupAttributes(resolved.filter(isAttributeEdit));
  const { planned, kept } = planRemovals(source, removals, others);
  const splices = [
    ...fitRemovals(
      planned,
      [...kept, ...texts].flatMap(({ index, edit, targets }) =>
        attribute(index, () =>
          mark(index, [planEdit({ ...source, removed }, edit, targets)]),
        ),
      ),
      {
        text: source.text,
        parents: new Map(
          [...removals, ...others].map((resolved) => [
            resolved.index,
            JSON.stringify(getEditedParent(resolved)),
          ]),
        ),
      },
    ),
    ...attributes.flatMap(({ index, target, changes }) =>
      attribute(index, () =>
        mark(index, editAttributes(source, target, changes)),
      ),
    ),
  ];

  assertDisjoint(splices);

  return { structural: [...removals, ...others], texts, attributes, splices };
}

/**
 * resolves the target of one edit
 * @param source parsed original source
 * @param edit checked edit
 * @returns the target nodes; exactly one for edits of one node
 */
function resolve(source: PatchSource, edit: PatchEdit): TargetRun {
  return ['replace', 'remove', 'insert'].includes(edit.action)
    ? resolveTarget(source, edit.target)
    : [resolveSingleTarget(source, edit.target)];
}

/**
 * plans the splice of one replacement, insertion or text edit
 * @param source parsed original source
 * @param edit checked edit
 * @param targets resolved target nodes
 * @returns the splice
 */
function planEdit(
  source: PlanningSource,
  edit: PlacingEdit | ReplaceTextEdit,
  targets: TargetRun,
): Splice {
  switch (edit.action) {
    case 'replace':
      return replaceNodes(source, targets, edit.content);
    case 'insert':
      return insertNodes(source, targets, edit);
    default:
      return replaceText(source, targets[0], edit);
  }
}

/**
 * collects the attribute changes of each node in batch order
 * @param edits resolved attribute edits
 * @returns one group per target node
 * @throws {PatchError} `ambiguous` when one batch changes a key of one node twice
 */
function groupAttributes(edits: readonly AttributeEdit[]): AttributeGroup[] {
  const groups = edits.reduce<Map<string, AttributeGroup>>(
    (found, { index, edit, targets }) => {
      const [target] = targets;
      const key = JSON.stringify(target.path);
      const group = found.get(key) ?? { index, target, changes: [] };

      if (group.changes.some((change) => change.key === edit.key)) {
        throw new PatchError(
          'ambiguous',
          `The attribute "${edit.key}" is changed twice in one batch.`,
          index,
        );
      }

      const change: AttributeChange =
        edit.action === 'setAttribute'
          ? { key: edit.key, value: edit.value }
          : { key: edit.key };

      return new Map(found).set(key, {
        ...group,
        changes: [...group.changes, change],
      });
    },
    new Map(),
  );

  return [...groups.values()];
}

/**
 * checks whether a resolved edit changes an attribute
 * @param resolved edit with the nodes its target names
 * @returns whether it sets or deletes an attribute
 */
function isAttributeEdit(resolved: ResolvedEdit): resolved is AttributeEdit {
  return ['setAttribute', 'deleteAttribute'].includes(resolved.edit.action);
}

/**
 * checks whether a resolved edit places new nodes
 * @param resolved an edit with its target nodes
 * @returns whether it is a `replace` or `insert` edit
 */
function isPlacingEdit(
  resolved: ResolvedEdit,
): resolved is ResolvedEdit<PlacingEdit> {
  return ['replace', 'insert'].includes(resolved.edit.action);
}

/**
 * checks whether a resolved edit replaces text
 * @param resolved an edit with its target nodes
 * @returns whether it is a `replaceText` edit
 */
function isTextEdit(
  resolved: ResolvedEdit,
): resolved is ResolvedEdit<ReplaceTextEdit> {
  return resolved.edit.action === 'replaceText';
}

/**
 * attributes splices to the edit that planned them
 * @param edit position of the edit within the batch
 * @param splices planned splices
 * @returns the splices with the edit position
 */
function mark(edit: number, splices: readonly Splice[]): PlannedSplice[] {
  return splices.map((splice) => ({ ...splice, edit }));
}

/**
 * refuses splices that touch overlapping source; two insertions at one offset
 * overlap because their order would be ambiguous
 * @param splices planned splices
 * @throws {PatchError} `overlap` when two splices overlap
 */
function assertDisjoint(splices: readonly PlannedSplice[]): void {
  const sorted = [...splices].sort(
    (left, right) => left.start - right.start || left.end - right.end,
  );

  // sorted by start, disjoint splices end in order, so a splice can only
  // overlap the one before it
  for (const [position, splice] of sorted.entries()) {
    const previous = sorted[position - 1];

    if (previous !== undefined && overlaps(previous, splice)) {
      throw new PatchError(
        'overlap',
        `Patch edits overlap at source offsets ${previous.start}-${previous.end} and ${splice.start}-${splice.end}.`,
        splice.edit,
      );
    }
  }
}

/**
 * checks whether two splices touch overlapping source
 * @param left earlier splice
 * @param right later splice
 * @returns whether they overlap or insert at one offset
 */
function overlaps(left: Splice, right: Splice): boolean {
  const isSamePoint =
    left.start === left.end &&
    right.start === right.end &&
    left.start === right.start;

  return isSamePoint || (right.start < left.end && left.start < right.end);
}
