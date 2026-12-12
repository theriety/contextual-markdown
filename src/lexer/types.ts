import type { ParseOptions } from '#parser/types';

import type { HeadingDepth, Adapter, MdcxNode } from '#types';

import type { Attributes, SourceRange } from '#types/ast';

/** an existing current line selected by the owning source iterator */
export interface BlockSource {
  lines: readonly SourceLine[];
  index: number;
  line: SourceLine;
  context: SourceContext;
}

/** original source and shared parser state. locate accepts original offsets */
export interface SourceContext {
  bypassAdapter?: Adapter<MdcxNode<string>>;
  source: string;
  /** metadata syntax extents of parsed nodes, keyed by node type and source offsets; internal to the parser and `patch` */
  extents: Map<string, MetadataRange>;
  budget: ParseBudget;
  definitions: Map<string, ReferenceDefinition>;
  options: ParseOptions;
  locate(start: number, end: number): SourceRange;
}

/** source extents of the metadata syntax written for one node */
export interface MetadataRange {
  /** the annotation's `{...}` mapping, or an empty extent where a mapping would be written when it has none */
  attributes?: SourceRange;
  /** the annotation's `#ref` suffix, when it has one */
  ref?: SourceRange;
  /** the YAML body between the front-matter fences of a document root */
  frontMatter?: SourceRange;
}

/** shared recursion accounting across all syntax contexts */
export interface ParseBudget {
  depth: number;
  limit: number;
  enter(): void;
  leave(): void;
}

/** physical line excluding its line ending */
export interface SourceLine {
  view: SourceView;
  end: number;
  isLazy?: boolean;
}

/** positioned block syntax resolved before semantic construction */
export interface BlockEvent {
  type: string;
  view: SourceView;
  namespace?: string;
  attributes?: Attributes;
  ref?: string;
  /** source extents of the annotation mapping, or its insertion point, and reference */
  metadataRange?: MetadataRange;
  isCustom?: boolean;
  /** lexical body without its owning annotation envelope */
  body?: SourceView;
  /** explicit source type selector, distinct from inferred native type */
  selector?: string;
  listMarker?: string;
  children?: BlockEvent[];
  inline?: SourceView;
  value?: string;
  depth?: HeadingDepth;
  ordered?: boolean;
  start?: number;
  spread?: boolean;
  checked?: boolean | null;
  lang?: string | null;
  meta?: string | null;
  definition?: ReferenceDefinition;
  align?: Array<'left' | 'right' | 'center' | null>;
  hasHeader?: boolean;
}

/** a source region with a mapping for every UTF-16 boundary */
export interface SourceView {
  text: string;
  /** reads an integer boundary in the inclusive range 0..text.length */
  mapOffset(index: number): number;
}

/** document-level Markdown reference association */
export interface ReferenceDefinition {
  identifier: string;
  url: string;
  label?: string;
  title?: string | null;
}
