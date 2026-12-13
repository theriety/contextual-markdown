import { toRoot } from '#mdcx';
import { writeFlow } from '#stringifier/block';
import { createWriterContext } from '#stringifier/context';
import { stringifyDocumentMetadata } from '#stringifier/document';
import { projectOmissions } from '#stringifier/omit';

import { isMarkdownShape, validateTree, walk } from '#tree';

import type { Mdcx } from '#mdcx';

import type { StringifyOptions } from '#stringifier/types';

import type { MdcxRoot } from '#types';

export { stringifyInlineContent } from '#stringifier/inline';

export { StringifyError } from '#stringifier/errors';

/**
 * serializes the canonical MDCX AST without resolving namespaces or mutating it
 * @param document semantic Markdown or application document, wrapped or plain
 * @param options profile and closing-marker output controls
 * @returns deterministic source preserving all representable semantics
 */
export function stringify<A extends string>(
  document: Mdcx<A> | MdcxRoot<A>,
  options: StringifyOptions = {},
): string {
  const source = toRoot(document);
  validateTree(source);
  const writer = createWriterContext(options);
  const ast = projectOmissions(source, options.omit, writer);
  const context = { ...writer, definitions: collectDefinitions(ast) };

  return [
    stringifyDocumentMetadata(ast, context),
    writeFlow(ast.children, context),
  ]
    .filter((part) => part !== '')
    .join('\n\n');
}

/**
 * indexes reference resources in document order for label recognition
 * @param root validated document snapshot
 * @returns identifiers recognized by native reference syntax
 */
function collectDefinitions(root: MdcxRoot<string>): ReadonlySet<string> {
  const definitions = new Set<string>();
  walk(root, ({ node }) => {
    if (isMarkdownShape(node) && node.type === 'definition') {
      definitions.add(node.identifier);
    }
  });

  return definitions;
}
