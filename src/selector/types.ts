import type { NodePath } from '#tree';

import type {
  DeepReadonly,
  MdcxNode,
  ReadonlyJsonValue,
  SourceRange,
} from '#types';

import type { NodeSelector } from '#validator/types';

/**
 * node-level query checked by `select()`; every given criterion must hold
 * for a node to match, and line numbers are never a criterion
 */
export interface NodeQuery {
  /** `kind:type` selectors, any of which the node must match, e.g. `state:task`, `common:heading`, `acme:*` */
  readonly node?: NodeSelector | readonly NodeSelector[];
  /** references, any of which the node must carry */
  readonly ref?: string | readonly string[];
  /** a run of siblings in document order, from one referenced node through another */
  readonly span?: RefSpan;
  /** attribute conditions keyed by attribute name, all of which must hold */
  readonly where?: Readonly<Record<string, AttributeCondition>>;
  /** sections, any of which the node must belong to as the heading or one of the siblings it owns */
  readonly section?: SectionSelector | readonly SectionSelector[];
  /** first-cell texts, one of which a table row must start with */
  readonly row?: string | readonly string[];
  /** a scope query; the node must be one of its matches or descend from one */
  readonly within?: NodeQuery;
  /** neighbours to return instead of the matching nodes themselves, merged in document order */
  readonly axis?: QueryAxis | readonly QueryAxis[];
  /** words in a block's own text: a paragraph, heading or table cell, or a code block's value */
  readonly text?: TextPattern | TextQuery;
  /** refs, any of which the node points at through a link in its own text or an attribute */
  readonly refersTo?: string | readonly string[] | RefersTo;
}

/** text to find: a string matched literally, a regular expression, or any one of several */
export type TextPattern = string | RegExp | ReadonlyArray<string | RegExp>;

/** text to find, with matching options */
export interface TextQuery {
  /** text to find */
  readonly pattern: TextPattern;
  /** whether case is ignored; strings ignore it unless this is false, and a regular expression keeps its own flag unless this is given */
  readonly ignoreCase?: boolean;
  /** whether a match must stand as a whole word */
  readonly wholeWord?: boolean;
}

/** refs to find pointed at, with where they must be named */
export interface RefersTo {
  /** refs pointed at; any one is enough */
  readonly ref: string | readonly string[];
  /** document a reference must name, as written before its `#`; any document when omitted */
  readonly document?: string;
  /** attributes whose strings are all read as refs, in place of attributes naming refs the document carries */
  readonly attributes?: readonly string[];
}

/** inclusive sibling run between two references */
export interface RefSpan {
  /** reference of the first node in the run */
  readonly from: string;
  /** reference of the last node in the run; a sibling at or after `from` */
  readonly to: string;
}

/** a heading text matching that heading at any level, or a heading path */
export type SectionSelector = string | HeadingPath;

/** an unbroken chain of headings, each directly enclosing the next */
export interface HeadingPath {
  /** heading texts from an enclosing heading at any level down to the target, e.g. `['Plan', 'Tasks']` */
  readonly path: readonly string[];
}

/** relation from each matching node to the nodes returned in its place */
export type QueryAxis = 'parent' | 'children' | 'siblings';

/**
 * attribute test: a scalar is shorthand for equality; arrays and mappings
 * compare through `equals`
 */
export type AttributeCondition =
  | string
  | number
  | boolean
  | null
  | EqualityCondition
  | MembershipCondition
  | InclusionCondition
  | PresenceCondition
  | NegatedCondition
  | TextCondition
  | AttributePredicate;

/** holds when the attribute is present and deeply equal to the value */
export interface EqualityCondition {
  /** expected value */
  readonly equals: ReadonlyJsonValue;
}

/** holds when the attribute is present and deeply equal to any of the values */
export interface MembershipCondition {
  /** accepted values */
  readonly in: readonly ReadonlyJsonValue[];
}

/** holds when the attribute is an array containing an element deeply equal to the value */
export interface InclusionCondition {
  /** element to find */
  readonly includes: ReadonlyJsonValue;
}

/** holds when the attribute's presence matches */
export interface PresenceCondition {
  /** true requires the attribute, false requires its absence */
  readonly exists: boolean;
}

/** holds when the inner condition does not */
export interface NegatedCondition {
  /** condition to negate */
  readonly not: AttributeCondition;
}

/** holds when the attribute is a string, or an array of strings, holding the text */
export interface TextCondition {
  /** text to find */
  readonly matches: TextPattern | TextQuery;
}

/** the caller's own attribute test, given the value or undefined when the attribute is absent */
export type AttributePredicate = (
  value: ReadonlyJsonValue | undefined,
) => boolean;

/** a ref a node points at */
export interface Reference {
  /** the ref pointed at */
  readonly ref: string;
  /** the document named before the ref's `#`; absent for a ref in the same document */
  readonly document?: string;
  /** whether a link in the node's own text or one of its attributes names the ref */
  readonly via: 'link' | 'attribute';
  /** the attribute naming the ref, when via is `attribute` */
  readonly attribute?: string;
}

/**
 * one node chosen by a query, addressable by `patch` through its path and range
 * @template A application namespaces the document may use
 */
export interface NodeMatch<A extends string = string> {
  /** read-only view of the matched node */
  readonly node: DeepReadonly<MdcxNode<A>>;
  /** structural path from the document root, as in validation issues */
  readonly path: NodePath;
  /** original source extent; the key is omitted when the tree was built without positions */
  readonly range?: SourceRange;
  /** refs the node points at, in attribute order and then in text order */
  readonly references: readonly Reference[];
}

/** a document node indexed with its position for query evaluation */
export interface IndexedNode {
  /** the node */
  readonly node: MdcxNode<string>;
  /** structural path from the document root */
  readonly path: NodePath;
  /** parent node; absent for the root */
  readonly parent?: IndexedNode;
  /** child nodes in order */
  readonly children: IndexedNode[];
  /** preorder index in the document */
  readonly order: number;
  /** index among the parent's children */
  readonly position: number;
}
