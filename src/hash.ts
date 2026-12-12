import { createHash } from 'node:crypto';

import { Mdcx, toRoot } from '#mdcx';
import { ParseError } from '#parser/errors';

import { CANONICAL_VERSION, isNode, normalizeNode } from '#tree';

import type { NodeShape } from '#types';

/** a document, or any node shape; a generic `Mdcx<A> | MdcxNode<A>` signature rejects read-only nodes from `get` and the full node type is checked at runtime because its recursive comparison exceeds the compiler's instantiation limit */
export type HashInput = Mdcx<string> | NodeShape;

/**
 * hashes the canonical content of one node, ignoring positions and formatting; text is hashed in its given Unicode form without NFC normalization, as `stringify` writes it, so text re-encoded by an editor or filesystem reads as changed
 * @param input document, root, block, or inline node; a wrapped document hashes as its root
 * @returns `mdcx-<canonical version>:sha256:<hex>`, equal for nodes with equal meaning and tagged with the normalizer version
 * @throws {ParseError} MDCX_AST_INVALID when a plain value is not a valid node
 */
export function hash(input: HashInput): string {
  const node = input instanceof Mdcx ? toRoot(input) : input;

  if (!isNode(node)) {
    throw new ParseError('MDCX_AST_INVALID', 'Cannot hash an invalid node.');
  }

  const canonical = JSON.stringify(normalizeNode(node));
  const digest = createHash('sha256').update(canonical).digest('hex');

  return `mdcx-${CANONICAL_VERSION}:sha256:${digest}`;
}
