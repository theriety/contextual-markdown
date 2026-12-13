import { isDeepStrictEqual } from 'node:util';

import { toRoot } from '#mdcx';
import { parse } from '#parse';
import { isMarkdownShape } from '#tree';

import type { MdcxNode, MdcxFlowContent } from '#types';

import type { WriterContext } from './types';

/**
 * checks whether persistent metadata requires an annotation envelope
 * @param node semantic node
 * @returns whether namespace or metadata needs source representation
 */
export function hasMetadata(node: MdcxNode<string>): boolean {
  return (
    (node.kind ?? 'common') !== 'common' ||
    node.ref !== undefined ||
    Object.keys(node.attributes ?? {}).length > 0
  );
}

/**
 * checks only metadata selected for emission
 * @param node semantic node
 * @param context inclusion policy
 * @returns whether the selected envelope has content
 */
export function hasSelectedMetadata(
  node: MdcxNode<string>,
  context: WriterContext,
): boolean {
  return (
    writesType(node, context) ||
    (context.includes.includes('reference') && node.ref !== undefined) ||
    (context.includes.includes('attributes') &&
      Object.keys(node.attributes ?? {}).length > 0)
  );
}

/**
 * checks whether a node's classification is written, in full or as its type alone
 * @param node semantic node
 * @param context inclusion policy
 * @returns whether the node's annotation carries a selector
 */
export function writesType(
  node: MdcxNode<string>,
  context: WriterContext,
): boolean {
  return writesKind(node, context) || writesBareType(node, context);
}

/**
 * checks whether a node's kind is written, which a reader cannot assign back
 * @param node semantic node
 * @param context inclusion policy
 * @returns whether `type` is included and the node's kind differs from the kind a reader assigns it
 */
export function writesKind(
  node: MdcxNode<string>,
  context: WriterContext,
): boolean {
  return (
    context.includes.includes('type') &&
    (node.kind ?? 'common') !== readsKind(node, context)
  );
}

/**
 * checks whether a node whose kind a reader assigns back still needs its type
 * written, which holds for a node written in its named form, as no Markdown
 * body expresses its type
 * @param node semantic node
 * @param context inclusion policy
 * @returns whether the selector is the bare type
 */
export function writesBareType(
  node: MdcxNode<string>,
  context: WriterContext,
): boolean {
  return (
    context.includes.includes('type') &&
    (node.kind ?? 'common') === readsKind(node, context) &&
    isNamedForm(node)
  );
}

/**
 * checks whether a node is written in its named form, `::type` or
 * `:type[...]`, because its body is not a Markdown shape or is an empty
 * application paragraph or formatting run that Markdown cannot write
 * @param node semantic node
 * @returns whether the written form names the node's type
 */
export function isNamedForm(node: MdcxNode<string>): boolean {
  return !isMarkdownShape(node) || isEmptyApplication(node);
}

/**
 * checks for an application paragraph or formatting run without children,
 * which has no Markdown form
 * @param node semantic node
 * @returns whether the node is an empty application paragraph, emphasis, strong or delete
 */
export function isEmptyApplication<N extends MdcxNode<string>>(
  node: N,
): node is Extract<N, { children: unknown }> {
  return (
    (node.kind ?? 'common') !== 'common' &&
    ['paragraph', 'emphasis', 'strong', 'delete'].includes(node.type) &&
    'children' in node &&
    node.children.length === 0
  );
}

/**
 * finds the kind a reader parsing with the writer's default kind assigns a
 * node written without its kind: the default for a block, and for phrasing
 * only when an annotation or its named form marks it, as unannotated
 * phrasing stays `common`
 * @param node semantic node
 * @param context inclusion policy and whether the node is phrasing
 * @returns the assigned kind, or nothing when no default kind is set
 */
function readsKind(
  node: MdcxNode<string>,
  context: WriterContext,
): string | undefined {
  const { defaultNodeKind, includes } = context;

  if (defaultNodeKind === undefined || !context.isInPhrasing) {
    return defaultNodeKind;
  }

  const isAnnotated =
    (includes.includes('reference') && node.ref !== undefined) ||
    (includes.includes('attributes') &&
      Object.keys(node.attributes ?? {}).length > 0) ||
    isNamedForm(node);

  return isAnnotated ? defaultNodeKind : 'common';
}

/**
 * checks whether every node's classification is written, which selects the
 * explicit source forms that keep each node apart; with a default kind, the
 * nodes of that kind keep their plain forms
 * @param context inclusion policy
 * @returns whether `type` is included for every node
 */
export function writesEveryType(context: WriterContext): boolean {
  return (
    context.includes.includes('type') && context.defaultNodeKind === undefined
  );
}

/**
 * omits attributes reconstructed by the registered parser from the emitted body
 * @param node original semantic block
 * @param body custom representation
 * @param context ordered adapter registry and inclusion controls
 * @returns an immutable envelope projection
 */
export function omitInferredAttributes(
  node: MdcxFlowContent<string>,
  body: string,
  context: WriterContext,
): MdcxFlowContent<string> {
  const attributes = Object.entries(node.attributes ?? {});
  if (!context.includes.includes('attributes') || attributes.length === 0) {
    return node;
  }
  let inferredChildren: Array<MdcxFlowContent<string>>;
  try {
    inferredChildren = toRoot(
      parse(body, { adapters: context.adapters }),
    ).children;
  } catch {
    return node;
  }
  const inferred = inferredChildren[0];
  if (
    !inferred ||
    inferredChildren.length !== 1 ||
    inferred.type !== node.type ||
    (inferred.kind ?? 'common') !== (node.kind ?? 'common')
  ) {
    return node;
  }

  const inferredAttributes = inferred.attributes ?? {};

  return {
    ...node,
    attributes: Object.fromEntries(
      attributes.filter(
        ([key, value]) =>
          !Object.hasOwn(inferredAttributes, key) ||
          !isDeepStrictEqual(value, inferredAttributes[key]),
      ),
    ),
  };
}
