import { parseDocument, isMap } from 'yaml';

import { joinViews } from '#lexer/source';

import { readAttributes } from './annotation';

import { assertAnnotationNesting } from './annotation/nesting';

import { validateAnnotationNode } from './annotation/syntax';
import { ParseError } from './errors';

import type { SourceContext, SourceLine } from '#lexer/types';

import type { Attributes, SourceRange } from '#types';

import type { AnnotationContext } from './annotation';

/** recognized document metadata and remaining source lines */
export interface FrontMatterResult {
  attributes: Attributes;
  lines: readonly SourceLine[];
  /** extent of the YAML body between the fences, when the source has front matter */
  range?: SourceRange;
}

const MAX_FRONT_MATTER_BYTES = 65_536;

/**
 * parses one authoritative bounded YAML document mapping
 * @param lines physical source lines
 * @param context shared parsing and source context
 * @returns the resolved document metadata and remaining lines
 */
export function readFrontMatter(
  lines: readonly SourceLine[],
  context: SourceContext,
): FrontMatterResult {
  if (
    context.options.profile === 'commonmark' ||
    lines[0]?.view.text !== '---'
  ) {
    return { attributes: {}, lines };
  }

  let end = 1;
  const first = lines[end];

  if (!first) {
    throw new ParseError('MDCX_ANNOTATION_INVALID', 'Unclosed front matter.');
  }

  let closing: SourceLine | undefined = first;

  while (closing && !/^(?:---|\.\.\.)[ \t]*$/.test(closing.view.text)) {
    end++;
    closing = lines[end];
  }

  if (!closing) {
    throw new ParseError('MDCX_ANNOTATION_INVALID', 'Unclosed front matter.');
  }

  const body = joinViews(lines.slice(1, end).map((line) => line.view));
  const source = body.text;
  const range = context.locate(
    first.view.mapOffset(0),
    closing.view.mapOffset(0),
  );

  if (new TextEncoder().encode(source).length > MAX_FRONT_MATTER_BYTES) {
    throw new ParseError(
      'MDCX_ANNOTATION_INVALID',
      'Front matter exceeds 65536 UTF-8 bytes.',
    );
  }

  if (!source.trim()) {
    return { attributes: {}, lines: lines.slice(end + 1), range };
  }

  const annotationContext = {
    name: 'Front matter',
    position: context.locate(first.view.mapOffset(0), closing.view.mapOffset(0))
      .start,
  };
  assertAnnotationNesting({
    source,
    context: annotationContext,
    getPosition: (offset) =>
      context.locate(body.mapOffset(offset), body.mapOffset(offset)).start,
  });

  return {
    attributes: parseFrontMatterMapping(source, annotationContext),
    lines: lines.slice(end + 1),
    range,
  };
}

/**
 * validates the YAML document under the front-matter syntax policy
 * @param source complete metadata body
 * @param annotationContext original source location
 * @returns validated document attributes
 */
function parseFrontMatterMapping(
  source: string,
  annotationContext: AnnotationContext,
): Attributes {
  const document = parseDocument(source, {
    version: '1.2',
    schema: 'core',
    merge: false,
    uniqueKeys: true,
    stringKeys: true,
    strict: true,
    keepSourceTokens: true,
  });
  const issue = document.errors[0] ?? document.warnings[0];

  if (issue) {
    throw new ParseError(
      'MDCX_ANNOTATION_INVALID',
      `Invalid front matter: ${issue.message}`,
    );
  }

  validateAnnotationNode({
    node: document.contents,
    depth: 1,
    context: annotationContext,
  });

  if (!isMap(document.contents)) {
    throw new ParseError(
      'MDCX_ANNOTATION_INVALID',
      'Front matter must be a mapping.',
    );
  }

  return readAttributes(document.toJS({ maxAliasCount: 0 }), annotationContext);
}
