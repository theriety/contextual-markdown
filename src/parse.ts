import { recognizeBlocks } from '#lexer/block';
import { createContext, getSourceLines, createSourceView } from '#lexer/source';

import { Mdcx } from '#mdcx';

import { buildAst, transformNode } from '#parser/build';
import { ParseError } from '#parser/errors';

import { readFrontMatter } from '#parser/frontmatter';
import { parseInline } from '#parser/inline';

import { isPhrasing, validateParseOptions, validateTree } from '#tree';

import type { ParseOptions } from '#parser/types';

import type {
  MdcxPhrasingContent,
  RuntimeNamespace,
  ParsedNamespace,
} from '#types';

/**
 * parses original Markdown/MDCX source into one validated semantic document
 * @param source original source text
 * @param options parser configuration
 * @returns the resolved semantic document
 */
export function parse<const A extends string = never>(
  source: string,
  options: ParseOptions<A> = {},
): Mdcx<ParsedNamespace<A>> {
  validateParseOptions(options);
  const context = createContext(source, options);
  const frontmatter = readFrontMatter(
    getSourceLines(createSourceView(source)),
    context,
  );
  const events = recognizeBlocks(frontmatter.lines, context);
  const root = buildAst(events, context, frontmatter.attributes);
  validateTree(root);

  return new Mdcx(root);
}

/**
 * parses a standalone phrasing fragment using the same native scanner
 * @param source original source text
 * @param options parser configuration
 * @returns the resolved phrasing fragment
 */
export function parseInlineContent<const A extends string = never>(
  source: string,
  options: ParseOptions<A> = {},
): Array<MdcxPhrasingContent<ParsedNamespace<A>>> {
  validateParseOptions(options);

  if (options.document !== undefined) {
    throw new ParseError(
      'MDCX_AST_INVALID',
      'Document metadata is not applicable to an inline fragment.',
    );
  }

  const context = createContext(source, options);
  const nodes = parseInline(createSourceView(source), context);
  // validates the complete source fragment before hooks can hide duplicate
  // identities or excessive nesting by removing or replacing their owners
  validateTree({
    type: 'root',
    children: [{ type: 'paragraph', children: nodes }],
  });
  const transformed = options.onNode
    ? nodes
        .map((node) => transformNode(node, context))
        .filter((node) => node !== null)
    : nodes;
  const result: Array<MdcxPhrasingContent<RuntimeNamespace>> = [];

  for (const node of transformed) {
    if (!isPhrasing(node)) {
      throw new ParseError(
        'MDCX_AST_INVALID',
        'Inline transformation must return phrasing content.',
      );
    }

    result.push(node);
  }

  validateTree({
    type: 'root',
    children: [{ type: 'paragraph', children: result }],
  });

  return result;
}
