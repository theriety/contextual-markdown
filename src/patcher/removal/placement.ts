import { getChildren } from '#tree';

import { attribute } from '../errors';
import { getLayout } from '../layout';
import { replaceNodes } from '../nodes';
import { removeNodes } from '../removal';
import { lastTarget, locateNode } from '../targets';

import type { PlacingEdit, ResolvedEdit as Resolved } from '../plan';
import type {
  InsertEdit,
  InsertPosition,
  PatchSource,
  TargetNode,
  TargetRun,
} from '../types';

import type { PlannedRemoval } from './runs';

/**
 * plans the removals of a batch, letting an insertion beside a removed block
 * take the removed run's place
 * @param source parsed original source
 * @param removals merged removals of the batch
 * @param others the batch's replacements and insertions
 * @returns each removal with its splice, and the replacements and insertions still planned on their own
 */
export function planRemovals(
  source: PatchSource,
  removals: readonly Resolved[],
  others: ReadonlyArray<Resolved<PlacingEdit>>,
): { planned: PlannedRemoval[]; kept: Array<Resolved<PlacingEdit>> } {
  const absorbed = absorbInsertions(source, removals, others);
  const taken = new Set([...absorbed.values()].map(({ index }) => index));

  return {
    planned: removals.map((removal) => ({
      ...removal,
      splice: attribute(removal.index, () => {
        const insertion = absorbed.get(removal.index);

        return {
          ...(insertion
            ? replaceNodes(source, removal.targets, insertion.edit.content)
            : removeNodes(source, removal.targets)),
          edit: removal.index,
        };
      }),
    })),
    kept: others.filter(({ index }) => !taken.has(index)),
  };
}

/**
 * pairs a removed block run with the insertion placed beside one of its
 * nodes, such as the first child of a blockquote whose only paragraph goes:
 * the removed node no longer separates the insertion from anything, so the
 * insertion takes the run's place, as a replacement would
 * @param source parsed source of the batch
 * @param removals merged removals of the batch
 * @param others the batch's replacements and insertions
 * @returns the insertion taking each removal's place, by removal position; a removal claimed by several insertions keeps none
 */
function absorbInsertions(
  source: PatchSource,
  removals: readonly Resolved[],
  others: ReadonlyArray<Resolved<PlacingEdit>>,
): ReadonlyMap<number, Resolved<InsertEdit>> {
  const pairs = others.flatMap(
    (other): Array<[number, Resolved<InsertEdit>]> => {
      const { edit } = other;

      if (edit.action !== 'insert') {
        return [];
      }

      const anchor = findAnchor(source, edit.position, other.targets);
      const key = anchor && JSON.stringify(anchor.path);
      const removal =
        anchor && getLayout(anchor.node) !== 'phrasing'
          ? removals.find(({ targets }) =>
              targets.some(({ path }) => JSON.stringify(path) === key),
            )
          : undefined;

      return removal ? [[removal.index, { ...other, edit }]] : [];
    },
  );

  return new Map(
    pairs.filter(
      ([index]) => pairs.filter(([other]) => other === index).length === 1,
    ),
  );
}

/**
 * finds the node an insertion is placed beside
 * @param source parsed source of the batch
 * @param position where the insertion goes
 * @param targets the insertion's target run
 * @returns the node it goes before or after, or nothing for a child insertion into an empty node or several nodes
 */
function findAnchor(
  source: PatchSource,
  position: InsertPosition,
  targets: TargetRun,
): TargetNode | undefined {
  const [first] = targets;

  if (position === 'before' || position === 'after') {
    return position === 'before' ? first : lastTarget(targets);
  }

  const count = getChildren(first.node).length;

  return count === 0 || targets.length > 1
    ? undefined
    : locateNode(source, [
        ...first.path,
        'children',
        position === 'first' ? 0 : count - 1,
      ]);
}
