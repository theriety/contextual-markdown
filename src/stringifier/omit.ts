import { select } from '#select';

import {
  getChildren,
  isMarkdownPhrasingShape,
  isMarkdownShape,
  walk,
} from '#tree';

import type { NodePath } from '#tree';

import type { DeepReadonly, MdcxNode, MdcxRoot } from '#types';

import type {
  AttributeTarget,
  NodeTarget,
  OmitPredicate,
  OmitRule,
  StringifyOptions,
  WriterContext,
} from './types';

/** the omit rules of one call, with every matcher resolved to node paths */
interface Rules {
  readonly predicates: readonly OmitPredicate[];
  /** paths of the nodes left out */
  readonly omitted: ReadonlySet<string>;
  /** paths of the nodes written without their annotations */
  readonly unwrapped: ReadonlySet<string>;
  /** names of the attributes left out, by node path */
  readonly attributes: ReadonlyMap<string, ReadonlySet<string>>;
  /** whether node attributes are written, so predicates are offered them */
  readonly offersAttributes: boolean;
  /** whether the root's attributes are written as front matter */
  readonly offersRootAttributes: boolean;
  /** the kind an unwrapped block takes, so no selector is written for it */
  readonly blockKind: string;
}

/** what becomes of one node */
type Decision = 'keep' | 'omit' | 'unwrap';

/**
 * writes a tree without what the omit rules leave out; the root itself is
 * never left out, though its attributes may be
 * @param root validated document, never modified
 * @param omit the omit option
 * @param writer metadata categories the writer emits and the kind its reader assigns unannotated nodes
 * @returns the tree to write
 * @throws {TypeError} when a rule is malformed or a predicate answers otherwise than it may
 */
export function projectOmissions(
  root: MdcxRoot<string>,
  omit: StringifyOptions['omit'],
  writer: Pick<WriterContext, 'includes' | 'defaultNodeKind'>,
): MdcxRoot<string> {
  if (omit === undefined) {
    return root;
  }

  const rules = compileRules(root, omit, {
    offersAttributes: writer.includes.includes('attributes'),
    offersRootAttributes: writer.includes.includes('meta'),
    blockKind: writer.defaultNodeKind ?? 'common',
  });
  const projected = {
    ...projectAttributes(root, [], rules),
    children: projectChildren(root, [], rules),
  } as MdcxRoot<string>;
  const kept = collectDefinitions(projected);
  const lost = new Set(
    [...collectDefinitions(root)].filter((identifier) => !kept.has(identifier)),
  );

  return lost.size === 0
    ? projected
    : ({
        ...projected,
        children: inlineReferences(projected, lost),
      } as MdcxRoot<string>);
}

/**
 * finds the identifiers a document defines
 * @param root document
 * @returns the identifiers of its definitions
 */
function collectDefinitions(root: MdcxRoot<string>): Set<string> {
  const identifiers = new Set<string>();

  walk(root, ({ node }) => {
    if (isMarkdownShape(node) && node.type === 'definition') {
      identifiers.add(node.identifier);
    }
  });

  return identifiers;
}

/**
 * writes each reference whose definition was left out as its content: a link
 * reference as its children, an image reference as its alt text if any
 * @param parent projected node
 * @param lost identifiers whose definitions were left out
 * @returns the children to write
 */
function inlineReferences(
  parent: MdcxNode<string>,
  lost: ReadonlySet<string>,
): Array<MdcxNode<string>> {
  return getChildren(parent).flatMap((child): Array<MdcxNode<string>> => {
    if (
      isMarkdownShape(child) &&
      (child.type === 'linkReference' || child.type === 'imageReference') &&
      lost.has(child.identifier)
    ) {
      if (child.type === 'linkReference') {
        return inlineReferences(child, lost);
      }

      return child.alt ? [{ type: 'text', value: child.alt }] : [];
    }

    return 'children' in child
      ? withChildren(child, inlineReferences(child, lost))
      : [child];
  });
}

/**
 * gives a node its written children, leaving out a node they leave empty
 * where an empty one would not be written or read back; a table row or cell
 * is written empty, so the table keeps its columns
 * @param node original node
 * @param children the children to write
 * @param projected the node's other fields to write
 * @returns the node, or nothing in its place
 */
function withChildren(
  node: MdcxNode<string>,
  children: Array<MdcxNode<string>>,
  projected: object = node,
): Array<MdcxNode<string>> {
  const isEmptied =
    children.length === 0 &&
    getChildren(node).length > 0 &&
    !['tableRow', 'tableCell'].includes(node.type);

  return isEmptied ? [] : [{ ...projected, children } as MdcxNode<string>];
}

/**
 * resolves the rules of the omit option
 * @param root document the matchers select from
 * @param omit the omit option
 * @param offers which attributes the writer writes
 * @returns the resolved rules
 * @throws {TypeError} when a rule is malformed
 */
function compileRules(
  root: MdcxRoot<string>,
  omit: OmitRule | readonly OmitRule[],
  offers: Pick<
    Rules,
    'offersAttributes' | 'offersRootAttributes' | 'blockKind'
  >,
): Rules {
  const predicates: OmitPredicate[] = [];
  const omitted = new Set<string>();
  const unwrapped = new Set<string>();
  const attributes = new Map<string, Set<string>>();

  for (const rule of [omit].flat() as unknown[]) {
    if (typeof rule === 'function') {
      predicates.push(rule as OmitPredicate);
      continue;
    }

    const { attribute, unwrap, ...query } = checkMatcher(rule);
    const keys = select(root, query).map(({ path }) => JSON.stringify(path));

    for (const key of keys) {
      if (attribute !== undefined) {
        attributes.set(
          key,
          new Set([...(attributes.get(key) ?? []), ...[attribute].flat()]),
        );
      } else if (key !== '[]') {
        // the root is never left out, only its attributes
        (unwrap ? unwrapped : omitted).add(key);
      }
    }
  }

  return { predicates, omitted, unwrapped, attributes, ...offers };
}

/**
 * checks the fields a matcher adds to its node query
 * @param rule candidate matcher
 * @returns the rule, typed by the fields a matcher adds
 * @throws {TypeError} when the rule is no matcher or its fields are malformed
 */
function checkMatcher(rule: unknown): {
  attribute?: string | readonly string[];
  unwrap?: true;
} {
  if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) {
    throw new TypeError('An omit rule must be a node query or a predicate.');
  }

  const { attribute, unwrap } = rule as Record<string, unknown>;

  if (
    attribute !== undefined &&
    [attribute].flat().some((name) => typeof name !== 'string')
  ) {
    throw new TypeError('An omit attribute must be a name or a list of names.');
  }

  if (unwrap !== undefined && (unwrap !== true || attribute !== undefined)) {
    throw new TypeError(
      'An omit unwrap must be true, and only for nodes, not attributes.',
    );
  }

  return rule;
}

/**
 * writes the children of a node without what the rules leave out
 * @param parent original node
 * @param path structural path of the node
 * @param rules resolved rules
 * @returns the children to write
 */
function projectChildren(
  parent: MdcxNode<string>,
  path: NodePath,
  rules: Rules,
): Array<MdcxNode<string>> {
  return getChildren(parent).flatMap((child, index) => {
    const childPath: NodePath = [...path, 'children', index];
    const decision = decide(child, childPath, rules);

    if (decision === 'omit') {
      return keepPlace(parent, child, index);
    }

    if (decision === 'unwrap') {
      return unwrapNode(child, childPath, rules);
    }

    const node = projectAttributes(child, childPath, rules);

    return 'children' in child
      ? withChildren(child, projectChildren(child, childPath, rules), node)
      : [node];
  });
}

/**
 * decides what becomes of a node, asking each predicate once
 * @param node original node
 * @param path structural path of the node
 * @param rules resolved rules
 * @returns the decision
 */
function decide(
  node: MdcxNode<string>,
  path: NodePath,
  rules: Rules,
): Decision {
  const key = JSON.stringify(path);
  let decision: Decision = rules.unwrapped.has(key) ? 'unwrap' : 'keep';

  if (rules.omitted.has(key)) {
    return 'omit';
  }

  const target: NodeTarget = { node: view(node), path };

  for (const predicate of rules.predicates) {
    const answer = checkAnswer(predicate(target), true);

    if (answer === true) {
      return 'omit';
    }

    decision = answer === 'unwrap' ? 'unwrap' : decision;
  }

  return decision;
}

/**
 * keeps the place of a left-out node its parent needs: a table cell, or the
 * header row, is written empty
 * @param parent original parent
 * @param child left-out child
 * @param index position of the child
 * @returns what stands in its place
 */
function keepPlace(
  parent: MdcxNode<string>,
  child: MdcxNode<string>,
  index: number,
): Array<MdcxNode<string>> {
  const empty = { type: 'tableCell', children: [] } as MdcxNode<string>;

  if (child.type === 'tableCell') {
    return [empty];
  }

  return parent.type === 'table' && index === 0
    ? [
        {
          type: 'tableRow',
          children: getChildren(child).map(() => empty),
        } as MdcxNode<string>,
      ]
    : [];
}

/**
 * writes a node without its annotation: a Markdown node loses its reference
 * and attributes and takes the kind a reader assigns it unannotated, the
 * writer's default kind for a block and `common` for phrasing, and an
 * application node gives way to its content
 * @param node original node
 * @param path structural path of the node
 * @param rules resolved rules
 * @returns what stands in its place
 */
function unwrapNode(
  node: MdcxNode<string>,
  path: NodePath,
  rules: Rules,
): Array<MdcxNode<string>> {
  const children = projectChildren(node, path, rules);

  if (!isMarkdownShape(node)) {
    return children;
  }

  const kind = isMarkdownPhrasingShape(node) ? 'common' : rules.blockKind;
  const native = {
    ...withoutKeys(node, ['kind', 'form', 'ref', 'attributes']),
    ...(kind !== 'common' && { kind, form: 'block' }),
  };

  return 'children' in node
    ? withChildren(node, children, native)
    : [native as MdcxNode<string>];
}

/**
 * leaves out the attributes of a node the rules name
 * @param node original node
 * @param path structural path of the node
 * @param rules resolved rules
 * @returns the node with the attributes it keeps
 * @throws {TypeError} when a predicate answers an attribute otherwise than true or false
 */
function projectAttributes<N extends MdcxNode<string>>(
  node: N,
  path: NodePath,
  rules: Rules,
): N {
  const isOffered =
    path.length === 0 ? rules.offersRootAttributes : rules.offersAttributes;

  if (!isOffered || node.attributes === undefined) {
    return node;
  }

  const named = rules.attributes.get(JSON.stringify(path));
  const kept = Object.entries(node.attributes).filter(
    ([name, value]) =>
      named?.has(name) !== true &&
      rules.predicates.every(
        (predicate) =>
          !isAttributeOmitted(predicate, {
            node: view<MdcxNode<string>>(node),
            path,
            attribute: { name, value },
          }),
      ),
  );
  const rest = withoutKeys(node, ['attributes']);

  return (
    kept.length === 0 ? rest : { ...rest, attributes: Object.fromEntries(kept) }
  ) as N;
}

/**
 * copies a node without some of its fields
 * @param node original node
 * @param keys fields to leave out
 * @returns the copy
 */
function withoutKeys(
  node: MdcxNode<string>,
  keys: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(node).filter(([key]) => !keys.includes(key)),
  );
}

/**
 * asks a predicate about one attribute
 * @param predicate the rule asked
 * @param target the attribute with its node
 * @returns whether it is left out
 * @throws {TypeError} when the predicate answers otherwise than true or false
 */
function isAttributeOmitted(
  predicate: OmitPredicate,
  target: AttributeTarget,
): boolean {
  return checkAnswer(predicate(target), false) === true;
}

/**
 * checks a predicate's answer
 * @param answer what the predicate returned
 * @param isNode whether a node was asked, which may also be unwrapped
 * @returns the same answer, once it is one the target may receive
 * @throws {TypeError} when the answer is not `true`, `false`, or `'unwrap'` for a node
 */
function checkAnswer(answer: unknown, isNode: boolean): boolean | 'unwrap' {
  if (answer === true || answer === false || (isNode && answer === 'unwrap')) {
    return answer;
  }

  throw new TypeError(
    isNode
      ? "An omit predicate must answer a node with true, false, or 'unwrap'."
      : 'An omit predicate must answer an attribute with true or false.',
  );
}

/**
 * gives a predicate the node as it is, typed read-only
 * @param node original node
 * @returns the same node
 */
function view<N extends MdcxNode<string>>(node: N): DeepReadonly<N> {
  // a generic node defers the comparison with its deep read-only type, which exceeds the checker's depth for the whole union
  return node as DeepReadonly<N>;
}
