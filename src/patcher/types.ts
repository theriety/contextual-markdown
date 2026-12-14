import type { MetadataRange } from '#lexer/types';
import type { Mdcx } from '#mdcx';

import type { BaseParseOptions } from '#parser/types';

import type { NodeMatch, NodeQuery } from '#selector/types';

import type { NodePath } from '#tree';

import type { JsonValue, MdcxNode, MdcxRoot, NodeShape } from '#types';

import type { MdcxSchema } from '#validator/types';

/** a node to edit: a `select` match, checked against the source, or a query resolved through `select` */
export type PatchTarget = NodeMatch | NodeQuery;

/** source text written as is, or nodes, such as `select` or `Mdcx.get` return, written by `stringify`; a node's full shape is checked when the patch runs */
export type PatchContent = string | NodeShape | readonly NodeShape[];

/** where inserted content goes relative to its target */
export type InsertPosition = 'before' | 'after' | 'first' | 'last';

/** replaces the target nodes, one sibling run, with new content */
export interface ReplaceEdit {
  readonly action: 'replace';
  readonly target: PatchTarget;
  readonly content: PatchContent;
}

/** removes the target nodes, one sibling run, with the line breaks they own */
export interface RemoveEdit {
  readonly action: 'remove';
  readonly target: PatchTarget;
}

/** inserts content beside the target, or as the first or last child of one block */
export interface InsertEdit {
  readonly action: 'insert';
  readonly target: PatchTarget;
  readonly position: InsertPosition;
  readonly content: PatchContent;
}

/** sets one attribute of one node, in place inside its attribute mapping */
export interface SetAttributeEdit {
  readonly action: 'setAttribute';
  readonly target: PatchTarget;
  readonly key: string;
  readonly value: JsonValue;
}

/** deletes one attribute of one node, in place inside its attribute mapping */
export interface DeleteAttributeEdit {
  readonly action: 'deleteAttribute';
  readonly target: PatchTarget;
  readonly key: string;
}

/** replaces text that occurs exactly once inside one node's source */
export interface ReplaceTextEdit {
  readonly action: 'replaceText';
  readonly target: PatchTarget;
  readonly search: string;
  readonly replacement: string;
}

/** one edit of a patch batch */
export type PatchEdit =
  | ReplaceEdit
  | RemoveEdit
  | InsertEdit
  | SetAttributeEdit
  | DeleteAttributeEdit
  | ReplaceTextEdit;

/** strict parser configuration for both parses, plus an optional schema for the result */
export interface PatchOptions<
  A extends string = never,
> extends BaseParseOptions<A> {
  /** content-model schema the patched document must satisfy */
  schema?: MdcxSchema;
}

/** the patched source and its parsed document */
export interface PatchResult<A extends string = never> {
  readonly source: string;
  readonly document: Mdcx<A>;
}

/** one source replacement; an empty extent inserts */
export interface Splice {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** a splice and the position of the edit that planned it */
export interface PlannedSplice extends Splice {
  readonly edit: number;
}

/** a resolved target node and its place in the parsed source */
/** target nodes: one run of siblings in document order, never empty */
export type TargetRun = readonly [TargetNode, ...TargetNode[]];

export interface TargetNode {
  readonly node: MdcxNode<string>;
  readonly path: NodePath;
  readonly parent?: MdcxNode<string>;
  /** source offsets covering the node and any annotation written outside its range */
  readonly start: number;
  readonly end: number;
}

/** parsed source shared by every edit of one batch */
export interface PatchSource {
  readonly text: string;
  readonly root: MdcxRoot<string>;
  /** line break written in the source, reused for inserted lines */
  readonly newline: string;
  /** extents of the metadata syntax written for each node, keyed by node type and source offsets */
  readonly extents: ReadonlyMap<string, MetadataRange>;
  /** identifiers of the document's definitions, which reference syntax written into it resolves against */
  readonly definitions: ReadonlySet<string>;
  /** parses inline source as it reads in the document, with its options and definitions */
  readonly readInline: (fragment: string) => ReadonlyArray<MdcxNode<string>>;
  /** structural paths of the nodes the batch removes, as JSON, whose delimiters content beside them may repeat */
  readonly removed?: ReadonlySet<string>;
}

/** a parsed source with the nodes its batch removes, known once removals are planned */
export type PlanningSource = PatchSource &
  Required<Pick<PatchSource, 'removed'>>;
