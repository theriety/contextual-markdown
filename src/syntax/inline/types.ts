import type { SourceView } from '#lexer/types';

import type { SourceRange } from '#types';

/** capabilities required by the shared native recognition engine */
export interface InlineEnvironment<Node> {
  view: SourceView;
  context: InlineCoordinates;
  definitions: Pick<ReadonlySet<string>, 'has'>;
  sink: InlineSink<Node>;
  annotations?: InlineAnnotations<Node>;
  isStrikethroughEnabled?: boolean;
}

/** source range attached after recognition, independent of output representation */
export interface InlineCoordinates {
  locate(start: number, end: number): SourceRange;
}

/** output operations; recognition never inspects or mutates sink values */
export interface InlineSink<Node> {
  createLiteral(event: InlineLiteral, range: SourceRange): Node;
  createParent(
    type: 'strong' | 'emphasis' | 'delete',
    children: Node[],
    range: SourceRange,
  ): Node;
  createLink(input: InlineLinkInput<Node>): Node;
  append(children: Node[], node: Node, isRaw: boolean): void;
}

/** resolved literal event supplied directly to the selected output sink */
export type InlineLiteral =
  | { type: 'break'; value?: never }
  | { type: 'text' | 'inlineCode' | 'html'; value: string };

/** resolved bracket association and its already-recognized content */
export interface InlineLinkInput<Node> {
  match: LinkMatch;
  isImage: boolean;
  children: Node[];
  range: SourceRange;
}

/** resolved Markdown resource or reference association */
export type LinkMatch =
  | { end: number; url: string; title?: string | null }
  | {
      end: number;
      identifier: string;
      label: string;
      referenceType: 'full' | 'collapsed' | 'shortcut';
    };

/** optional MDCX adapter; absent in plain Markdown projections */
export interface InlineAnnotations<Node> {
  open(source: string, start: number): InlineSelector | undefined;
  close(input: InlineAnnotationInput<Node>): { node: Node; end: number };
}

/** complete recognized annotation body awaiting semantic construction */
export interface InlineAnnotationInput<Node> {
  selector: InlineSelector;
  children: Node[];
  end: number;
  range: SourceRange;
}

/** adjacent MDCX selector recognized by an optional syntax adapter */
export interface InlineSelector {
  bracket: number;
  type?: string;
  kind?: string;
}
