import type { SemanticFields } from '#types/diff';

/** changed own semantic fields */
export interface NodeDelta {
  from: SemanticFields;
  to: SemanticFields;
}

/**
 * preserves added, removed and changed semantic fields
 * @param source normalized source fields
 * @param target normalized target fields
 * @returns sparse before and after mappings
 */
export function computeNodeDelta(
  source: SemanticFields,
  target: SemanticFields,
): NodeDelta {
  const from: SemanticFields = {};
  const to: SemanticFields = {};

  for (const key of new Set([...Object.keys(source), ...Object.keys(target)])) {
    const before = source[key];
    const after = target[key];

    if (JSON.stringify(before) === JSON.stringify(after)) {
      continue;
    }

    if (before !== undefined) {
      Object.defineProperty(from, key, {
        value: before,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }

    if (after !== undefined) {
      Object.defineProperty(to, key, {
        value: after,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }

  return { from, to };
}
