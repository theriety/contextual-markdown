import type { IndexedNode } from '#selector/types';
import type { NodePath } from '#tree';

/** one way to read a cursor's node and attribute */
export interface Reading {
  /** whether a node occurrence is the one named */
  readonly matches: (entry: IndexedNode) => boolean;
  /** attribute of that node, absent when the cursor names the node */
  readonly attribute?: string;
}

/**
 * writes a node's position, which names a node carrying no ref
 * @param path structural path from the root
 * @returns `/` followed by the child indexes, such as `/3/1`; `/` for the root
 */
export function toPosition(path: NodePath): string {
  return `/${path.filter((step) => typeof step === 'number').join('/')}`;
}

/**
 * lists the ways a position name reads as a node and attribute: the longest
 * run of leading digit steps as the node, then each shorter run with the rest
 * as an attribute name, then the root with the attribute after `//` or `/`
 * @param name position such as `/3/1`, `/3/1/owner` or `//currentTask`
 * @returns each reading, the longest node path first
 */
export function readPosition(name: string): Reading[] {
  const steps = name.slice(1).split('/');
  const digits = steps.findIndex((step) => !/^\d+$/u.test(step));
  const depth = digits === -1 ? steps.length : digits;
  const nodes = Array.from({ length: depth }, (_, at): Reading => {
    const position = `/${steps.slice(0, depth - at).join('/')}`;
    const rest = steps.slice(depth - at);

    return {
      matches: ({ path }) => toPosition(path) === position,
      ...(rest.length > 0 && { attribute: rest.join('/') }),
    };
  });
  const root: Reading = {
    matches: ({ path }) => path.length === 0,
    ...(name !== '/' && {
      attribute: name.slice(name.startsWith('//') ? 2 : 1),
    }),
  };

  return [...nodes, root];
}
