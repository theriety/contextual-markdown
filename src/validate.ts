import { getChildren, walk } from '#tree';

import { checkAttributes } from '#validator/attributes';
import { matchChildren } from '#validator/children';
import { ValidationError } from '#validator/errors';
import {
  checkSchema,
  findRule,
  listSelectors,
  matchesSelector,
} from '#validator/schema';

import type { NodePath } from '#tree';

import type { MdcxNode, MdcxRoot } from '#types';

import type { MdcxSchema, NodeRule, ValidationIssue } from '#validator/types';

/**
 * checks a validated document tree against a content-model schema
 * @param root validated document tree; never modified
 * @param schema content-model schema
 * @throws {ValidationError} MDCX_SCHEMA_INVALID for a malformed schema, or
 *   MDCX_SCHEMA_VIOLATION listing every violation in document order
 */
export function validateDocument(
  root: MdcxRoot<string>,
  schema: MdcxSchema,
): void {
  checkSchema(schema);

  const issues: ValidationIssue[] = [];
  const roots = listSelectors(schema.root);

  if (
    roots.length > 0 &&
    roots.every(
      (selector) =>
        !matchesSelector(selector, root.kind ?? 'common', root.type),
    )
  ) {
    issues.push(
      locate(root, [], `The document root must match ${roots.join(' or ')}.`),
    );
  }

  walk(root, ({ node, path }) => {
    const rule = findRule(schema, node.kind ?? 'common', node.type);

    if (rule === undefined) {
      if (schema.unknown === 'reject') {
        issues.push(locate(node, path, 'No schema rule matches this node.'));
      }

      return;
    }

    issues.push(...checkNode(node, path, rule));
  });

  const [first, ...rest] = issues;

  if (first === undefined) {
    return;
  }

  const more = rest.length > 0 ? ` (and ${String(rest.length)} more)` : '';

  throw new ValidationError(
    'MDCX_SCHEMA_VIOLATION',
    `The document does not match the schema: ${first.message}${more}`,
    issues,
  );
}

/**
 * checks one node against its rule
 * @param node node to check
 * @param path structural path of the node
 * @param rule applicable rule
 * @returns violations found
 */
function checkNode(
  node: MdcxNode<string>,
  path: NodePath,
  rule: NodeRule,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const refProblem = checkRef(node.ref, rule.ref);

  if (refProblem !== undefined) {
    issues.push(locate(node, path, refProblem));
  }

  for (const { message, attribute } of checkAttributes(node.attributes, rule)) {
    issues.push({
      ...locate(
        node,
        path,
        `Attribute ${attribute.map(String).join('.')}: ${message}`,
      ),
      attribute,
    });
  }

  if (rule.children !== undefined) {
    const children = getChildren(node).map((child) => ({
      kind: child.kind ?? 'common',
      type: child.type,
    }));
    const mismatch = matchChildren(children, rule.children);

    if (mismatch !== undefined) {
      const found = children[mismatch.index];
      const problem =
        found === undefined
          ? `children end too early at position ${mismatch.index}`
          : `unexpected ${found.kind}:${found.type} at position ${mismatch.index}`;

      issues.push(
        locate(
          node,
          path,
          `Children do not match [${mismatch.expected}]: ${problem}.`,
        ),
      );
    }
  }

  return issues;
}

/**
 * checks a reference against a ref rule
 * @param ref the node's reference, if any
 * @param rule required, forbidden, or pattern constraint from the node rule
 * @returns a problem description, or undefined when the reference conforms
 */
function checkRef(
  ref: string | undefined,
  rule: NodeRule['ref'],
): string | undefined {
  if (rule === undefined) {
    return undefined;
  }

  if (rule === false) {
    return ref === undefined ? undefined : 'A reference is not allowed.';
  }

  if (ref === undefined) {
    return 'A reference is required.';
  }

  // search ignores lastIndex and the global flag, so a shared RegExp stays stateless
  return rule === true || ref.search(rule) !== -1
    ? undefined
    : `Reference "${ref}" does not match ${String(rule)}.`;
}

/**
 * creates an issue located at a node
 * @param node offending node
 * @param path structural path of the node
 * @param message explanation
 * @returns the issue
 */
function locate(
  node: MdcxNode<string>,
  path: NodePath,
  message: string,
): ValidationIssue {
  return {
    message,
    path,
    selector: `${node.kind ?? 'common'}:${node.type}`,
    ...(node.ref !== undefined && { ref: node.ref }),
    ...(node.range !== undefined && { range: node.range }),
  };
}
