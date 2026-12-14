import type { AdapterRegistry } from '#types/adapters';

/** canonical output controls shared by block and inline serialization */
export interface StringifyOptions {
  adapters?: AdapterRegistry;
  profile?: 'mdcx' | 'commonmark';
  closingMarkers?: ClosingMarkerPolicy;
  /** selects emitted metadata; classifications are excluded by default */
  includes?: Array<'meta' | 'type' | 'reference' | 'attributes' | 'closing'>;
}

/** resolved writer configuration */
export interface WriterContext {
  adapters?: AdapterRegistry;
  profile: 'mdcx' | 'commonmark';
  closingMarkers: ClosingMarkerPolicy;
  includes: NonNullable<StringifyOptions['includes']>;
  /** selects by namespace the nodes whose classification `type` writes; every node when absent */
  isClassified?: (kind: string) => boolean;
  definitions: ReadonlySet<string>;
  isInTable?: boolean;
  isInReferenceLabel?: boolean;
  /** bounded native delimiter candidate shared through formatting descendants */
  formattingCandidate?: number;
  /** delimiter preference for the current formatting occurrence */
  formattingMarker?: '*' | '_';
}

/** optional multiline closing-marker policy */
export type ClosingMarkerPolicy = 'all' | 'auto' | 'none';
