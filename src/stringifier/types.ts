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
