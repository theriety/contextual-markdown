import { matchesSelector, resolvePattern } from './schema';

import type { ResolvedPattern } from './schema';

import type { ChildPattern } from './types';

/** namespace and classification of one child */
export interface ChildKey {
  readonly kind: string;
  readonly type: string;
}

/** why a child sequence does not fit a content model */
export interface ContentMismatch {
  /** first child index the content model could not accept */
  readonly index: number;
  /** readable content model */
  readonly expected: string;
}

/**
 * matches a child sequence against an ordered content model, exploring every
 * repetition count so the result does not depend on greedy choices
 * @param children children in order
 * @param patterns content model
 * @returns undefined on a match, or where and why matching failed
 */
export function matchChildren(
  children: readonly ChildKey[],
  patterns: readonly ChildPattern[],
): ContentMismatch | undefined {
  const steps = patterns.map(resolvePattern);
  const failed = new Set<number>();
  let furthest = 0;

  const fits = (step: ResolvedPattern, child: ChildKey | undefined): boolean =>
    child !== undefined &&
    step.selectors.some((selector) =>
      matchesSelector(selector, child.kind, child.type),
    );

  const match = (index: number, stepIndex: number): boolean => {
    const key = index * (steps.length + 1) + stepIndex;
    const step = steps[stepIndex];

    if (step === undefined) {
      furthest = Math.max(furthest, index);

      return index === children.length;
    }

    if (failed.has(key)) {
      return false;
    }

    for (let count = 0; count <= step.max; count++) {
      if (count >= step.min && match(index + count, stepIndex + 1)) {
        return true;
      }

      if (!fits(step, children[index + count])) {
        furthest = Math.max(furthest, index + count);
        break;
      }
    }

    failed.add(key);

    return false;
  };

  return match(0, 0)
    ? undefined
    : { index: furthest, expected: describe(steps) };
}

/**
 * renders a content model for diagnostics
 * @param steps resolved content model
 * @returns e.g. `acme:title, common:paragraph{0,}`
 */
function describe(steps: readonly ResolvedPattern[]): string {
  if (steps.length === 0) {
    return 'no children';
  }

  return steps
    .map(({ selectors, min, max }) => {
      const choice =
        selectors.length === 1
          ? selectors.join('')
          : `(${selectors.join(' | ')})`;

      if (min === 1 && max === 1) {
        return choice;
      }

      return `${choice}{${min},${max === Infinity ? '' : max}}`;
    })
    .join(', ');
}
