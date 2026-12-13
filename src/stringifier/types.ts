import type { NodeQuery } from '#selector/types';

import type { NodePath } from '#tree';

import type { DeepReadonly, MdcxNode, ReadonlyJsonValue } from '#types';
import type { AdapterRegistry } from '#types/adapters';

/** canonical output controls shared by block and inline serialization */
export interface StringifyOptions {
  adapters?: AdapterRegistry;
  profile?: 'mdcx' | 'commonmark';
  closingMarkers?: ClosingMarkerPolicy;
  /** selects emitted metadata; classifications are excluded by default */
  includes?: Array<'meta' | 'type' | 'reference' | 'attributes' | 'closing'>;
  /** the kind a reader assigns unannotated nodes, as parse's option of the same name; `type` then leaves out classifications of this kind, and writes every one when absent */
  defaultNodeKind?: string;
  /** what to leave out of the written text, whatever any one rule matches; the tree is never changed */
  omit?: OmitRule | readonly OmitRule[];
}

/** a rule of the `omit` option */
export type OmitRule = OmitMatcher | OmitPredicate;

/** a node query whose every given field must hold, naming what to leave out of the nodes it selects */
export interface OmitMatcher extends NodeQuery {
  /** attributes to leave out of the selected nodes; with none, the nodes themselves go */
  readonly attribute?: string | readonly string[];
  /** keeps the selected nodes' content and leaves out only their annotations */
  readonly unwrap?: true;
}

/**
 * decides what to leave out, called at most once per node and once per
 * attribute `includes` would write
 * @param target the node, or one of its attributes
 * @returns `true` to leave it out, `'unwrap'` to keep a node's content without its annotation, or `false` to keep it
 */
export type OmitPredicate = (target: OmitTarget) => boolean | 'unwrap';

/** what an omit predicate decides on */
export type OmitTarget = NodeTarget | AttributeTarget;

/** a node an omit predicate decides on */
export interface NodeTarget {
  /** read-only view of the node */
  readonly node: DeepReadonly<MdcxNode<string>>;
  /** structural path from the document root, as select reports it */
  readonly path: NodePath;
}

/** an attribute an omit predicate decides on */
export interface AttributeTarget extends NodeTarget {
  /** the attribute, as `includes` would write it */
  readonly attribute: {
    readonly name: string;
    readonly value: ReadonlyJsonValue;
  };
}

/** resolved writer configuration */
export interface WriterContext {
  adapters?: AdapterRegistry;
  profile: 'mdcx' | 'commonmark';
  closingMarkers: ClosingMarkerPolicy;
  includes: NonNullable<StringifyOptions['includes']>;
  /** the kind whose classifications `type` leaves out; every classification is written when absent */
  defaultNodeKind?: string;
  definitions: ReadonlySet<string>;
  isInTable?: boolean;
  isInReferenceLabel?: boolean;
  /** whether phrasing is written, which a reader classifies only when annotated */
  isInPhrasing?: boolean;
  /** whether inline content opens a paragraph, where a leading `[label]:` reads as a definition */
  isAtParagraphStart?: boolean;
  /** whether inline content is written in a paragraph, where text may break lines */
  isInParagraph?: boolean;
  /** bounded native delimiter candidate shared through formatting descendants */
  formattingCandidate?: number;
  /** delimiter preference for the current formatting occurrence */
  formattingMarker?: '*' | '_';
}

/** optional multiline closing-marker policy */
export type ClosingMarkerPolicy = 'all' | 'auto' | 'none';
