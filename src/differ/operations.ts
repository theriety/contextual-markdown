import { computeNodeDelta } from './delta';

import type { DiffOperation } from '#types/diff';

import type { IndexedNode } from './indexer';
import type { TreeMatches } from './matcher';

/** binary-search inputs for ordered sibling matching */
interface InsertionSlotParams {
  tails: number[];
  ranks: number[];
  rank: number;
}

/**
 * reports snapshot-relative changes without reconciling caller trees
 * @param matches indexed occurrences and matching decisions
 * @returns deterministic semantic operations
 */
export function generateOperations(matches: TreeMatches): DiffOperation[] {
  const { source, target, forward, reverse } = matches;
  const operations: DiffOperation[] = [];
  const unchanged = new Set(
    source.filter(
      (entry) => entry.fingerprint === forward.get(entry)?.fingerprint,
    ),
  );
  const stationary = findStationary(matches);

  for (const entry of source) {
    if (!hasUnchangedAncestor(entry, unchanged)) {
      operations.push(...createSourceOperations(entry, matches, stationary));
    }
  }

  const unchangedTargets = new Set(
    target.filter((entry) => {
      const previous = reverse.get(entry);

      return previous !== undefined && unchanged.has(previous);
    }),
  );

  for (const entry of target) {
    if (hasUnchangedAncestor(entry, unchangedTargets)) {
      continue;
    }

    if (!reverse.has(entry) && (!entry.parent || reverse.has(entry.parent))) {
      operations.push({
        type: 'insert',
        targetPath: entry.path,
        node: entry.node,
        identity: entry.identity,
      });
    }
  }

  return operations;
}

/**
 * ignores text segmentation and other normalized spelling differences below an equal subtree
 * @param entry source occurrence
 * @param unchanged semantically equal matched subtrees
 * @returns whether an ancestor already proves equality
 */
function hasUnchangedAncestor(
  entry: IndexedNode,
  unchanged: Set<IndexedNode>,
): boolean {
  let parent = entry.parent;

  while (parent) {
    if (unchanged.has(parent)) {
      return true;
    }

    parent = parent.parent;
  }

  return false;
}

/**
 * retains a longest ordered sequence of matched siblings so insertion does not imply moves
 * @param matches bidirectional occurrence matching
 * @returns source occurrences whose sibling order remains stable
 */
function findStationary(matches: TreeMatches): Set<IndexedNode> {
  const stationary = new Set<IndexedNode>();

  for (const parent of matches.target) {
    const sourceParent = matches.reverse.get(parent);
    const siblings = parent.children
      .map((child) => matches.reverse.get(child))
      .filter(
        (child): child is IndexedNode =>
          child !== undefined && child.parent === sourceParent,
      );

    for (const entry of findOrderedSubsequence(siblings)) {
      stationary.add(entry);
    }
  }

  return stationary;
}

/**
 * describes one original occurrence and its matched target
 * @param entry source occurrence
 * @param matches bidirectional occurrence index
 * @param stationary siblings retained in order
 * @returns own-field, movement or removal operations
 */
function createSourceOperations(
  entry: IndexedNode,
  matches: TreeMatches,
  stationary: Set<IndexedNode>,
): DiffOperation[] {
  const next = matches.forward.get(entry);

  if (!next) {
    return !entry.parent || matches.forward.has(entry.parent)
      ? [
          {
            type: 'delete',
            sourcePath: entry.path,
            node: entry.node,
            identity: entry.identity,
          },
        ]
      : [];
  }

  const operations: DiffOperation[] = [];
  const location = {
    sourcePath: entry.path,
    targetPath: next.path,
    old: entry.node,
    new: next.node,
    identity: entry.identity,
  };

  if (
    entry.parent &&
    (matches.forward.get(entry.parent) !== next.parent ||
      !stationary.has(entry))
  ) {
    operations.push({ type: 'move', ...location });
  }

  const delta = computeNodeDelta(entry.fields, next.fields);

  if (Object.keys(delta.from).length > 0 || Object.keys(delta.to).length > 0) {
    operations.push({ type: 'update', ...location, ...delta });
  }

  return operations;
}

/**
 * computes a longest strictly increasing sibling-index subsequence
 * @param siblings source occurrences in target order
 * @returns retained occurrences in reverse order
 */
function findOrderedSubsequence(siblings: IndexedNode[]): IndexedNode[] {
  const tails: number[] = [];
  const predecessors: number[] = [];
  const ranks = siblings.map((child) => Number(child.path.at(-1)));

  for (const [index, rank] of ranks.entries()) {
    const slot = findInsertionSlot({ tails, ranks, rank });
    predecessors[index] = tails[slot - 1] ?? -1;
    tails[slot] = index;
  }

  const result: IndexedNode[] = [];
  let cursor = tails.at(-1) ?? -1;

  while (cursor >= 0) {
    result.push(siblings[cursor]!);
    cursor = predecessors[cursor]!;
  }

  return result;
}

/**
 * finds the first subsequence tail at or above the current source rank
 * @param params source ranks and current subsequence tails
 * @returns first tail index whose source rank is not smaller
 */
function findInsertionSlot(params: InsertionSlotParams): number {
  const { tails, ranks, rank } = params;
  let low = 0;
  let high = tails.length;

  while (low < high) {
    const middle = (low + high) >>> 1;
    const tail = tails[middle]!;
    const previous = ranks[tail]!;

    if (previous < rank) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}
