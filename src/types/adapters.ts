import type {
  MdcxFlowContent,
  MdcxNode,
  MdcxPhrasingContent,
  ReadonlyAttributes,
} from './ast';

/** paired application body codecs within the native document pipeline */
export interface Adapter<
  Node extends MdcxNode<string> = MdcxFlowContent<string>,
> {
  kind?: string;
  custom?: {
    parse(body: string, context: ParseAdapterContext): Node | null;
    stringify(node: Node, context: StringifyAdapterContext): string | null;
  };
}

/** ordered semantic type registrations shared by parser and writer */
export type AdapterRegistry = Readonly<
  Record<string, Adapter<MdcxNode<string>>>
>;

/** package-owned recursion available to a body recognizer */
export interface ParseAdapterContext {
  readonly type: string | undefined;
  readonly kind: string;
  readonly ref?: string;
  readonly attributes: ReadonlyAttributes;
  defaultParse(body: string): Array<MdcxFlowContent<string>>;
  parseBlocks(body: string): Array<MdcxFlowContent<string>>;
  parseInline(body: string): Array<MdcxPhrasingContent<string>>;
}

/** package-owned body serialization with inherited output configuration */
export interface StringifyAdapterContext {
  stringifyBlock(node: MdcxFlowContent<string>): string;
  stringifyBlocks(nodes: ReadonlyArray<MdcxFlowContent<string>>): string;
  stringifyInline(nodes: ReadonlyArray<MdcxPhrasingContent<string>>): string;
  defaultStringify(node: MdcxFlowContent<string>): string;
}
