import { toRoot } from '#mdcx';

import { normalize } from '#tree';

import { matchTrees } from './differ/matcher';
import { generateOperations } from './differ/operations';

import type { Mdcx } from '#mdcx';

import type { MdcxRoot } from '#types/ast';

import type { Diff } from '#types/diff';

/**
 * compares canonical documents without mutating them or assigning references
 * @param source original document snapshot, wrapped or plain
 * @param target edited document snapshot, wrapped or plain
 * @returns snapshot-relative semantic changes and their counts
 */
export function diff(
  source: Mdcx<string> | MdcxRoot<string>,
  target: Mdcx<string> | MdcxRoot<string>,
): Diff {
  const sourceAst = toRoot(source);
  const targetAst = toRoot(target);
  const operations =
    JSON.stringify(normalize(sourceAst)) ===
    JSON.stringify(normalize(targetAst))
      ? []
      : generateOperations(matchTrees(sourceAst, targetAst));

  return {
    sourceAst,
    targetAst,
    operations,
    summary: {
      inserts: operations.filter((operation) => operation.type === 'insert')
        .length,
      deletes: operations.filter((operation) => operation.type === 'delete')
        .length,
      updates: operations.filter((operation) => operation.type === 'update')
        .length,
      moves: operations.filter((operation) => operation.type === 'move').length,
    },
  };
}
