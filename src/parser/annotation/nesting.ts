import { CST, Parser } from 'yaml';

import { createAnnotationProfileError, MAX_ANNOTATION_DEPTH } from './syntax';

import type { SourcePosition } from '#types';

import type { AnnotationContext } from '../annotation';

/** source and original-coordinate capabilities for pre-composition resource checks */
export interface AnnotationNestingSource {
  source: string;
  context: AnnotationContext;
  getPosition(offset: number): SourcePosition;
}

interface PendingToken {
  token: CST.Token;
  depth: number;
}

/**
 * bounds collection nesting before YAML's recursive semantic composition
 *
 * the installed YAML parser builds concrete syntax with an explicit stack. This
 * iterative traversal counts actual collection tokens, so quoted strings, plain
 * scalar punctuation, comments and block scalar bodies remain opaque. Existing
 * byte caps bound the temporary CST. Normal YAML errors remain parseDocument's
 * responsibility after this resource preflight succeeds
 * @param input bounded YAML source and its original-coordinate mapping
 */
export function assertAnnotationNesting(input: AnnotationNestingSource): void {
  for (const token of new Parser().parse(input.source)) {
    const pending: PendingToken[] = [{ token, depth: 0 }];
    let current: PendingToken | undefined;

    while ((current = pending.pop())) {
      visitToken(current, pending, input);
    }
  }
}

/**
 * records descendants without recursively walking their syntax
 * @param current current syntax token and containing collection depth
 * @param pending iterative work stack
 * @param input bounded source and original coordinates
 */
function visitToken(
  current: PendingToken,
  pending: PendingToken[],
  input: AnnotationNestingSource,
): void {
  const { token, depth } = current;

  if (token.type === 'document') {
    if (token.value) {
      pending.push({ token: token.value, depth });
    }

    return;
  }

  if (!CST.isCollection(token)) {
    return;
  }

  const collectionDepth = depth + 1;
  assertDepth(collectionDepth, token.offset, input);
  const isFlowSequence =
    token.type === 'flow-collection' && token.start.type === 'flow-seq-start';

  for (const item of token.items.toReversed()) {
    // YAML flow sequences may contain an implicit one-pair map: [key: value].
    // it has no separate collection token, but counts as a semantic mapping
    const isImplicitMap =
      isFlowSequence &&
      (item.sep !== undefined ||
        item.start.some((part) => part.type === 'explicit-key-ind'));
    const childDepth = collectionDepth + Number(isImplicitMap);

    if (isImplicitMap) {
      assertDepth(childDepth, item.key?.offset ?? token.offset, input);
    }

    if (item.value) {
      pending.push({ token: item.value, depth: childDepth });
    }

    if (item.key) {
      pending.push({ token: item.key, depth: childDepth });
    }
  }
}

/**
 * rejects the first collection beyond the shared annotation limit
 * @param depth semantic collection depth, including the root mapping
 * @param offset offending collection's source boundary
 * @param input original-coordinate mapping and diagnostic context
 */
function assertDepth(
  depth: number,
  offset: number,
  input: AnnotationNestingSource,
): void {
  if (depth > MAX_ANNOTATION_DEPTH) {
    throw createAnnotationProfileError({
      message: `collection depth exceeds the limit of ${MAX_ANNOTATION_DEPTH}.`,
      context: input.context,
      position: input.getPosition(offset),
    });
  }
}
