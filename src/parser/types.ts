import type {
  Attributes,
  ReadonlyAttributes,
  MdcxNode,
  SourceRange,
} from '#types';
import type { AdapterRegistry } from '#types/adapters';

/** selects rejection or explicit diagnosed repair */
export type ParseMode = 'strict' | 'recover';

/** parsing configuration with mandatory recovery diagnostics */
export type ParseOptions<A extends string = string> = BaseParseOptions<A> &
  (
    | { mode?: 'strict'; onDiagnostic?: (diagnostic: ParseDiagnostic) => void }
    | { mode: 'recover'; onDiagnostic: (diagnostic: ParseDiagnostic) => void }
  );

/** reports an error or an explicit recovery at its original source location */
export interface ParseDiagnostic {
  code: string;
  severity: 'warning' | 'error';
  message: string;
  range?: SourceRange;
}

/** parser configuration */
export interface BaseParseOptions<A extends string = string> {
  adapters?: AdapterRegistry;
  profile?: GrammarProfile;
  defaultNodeKind?: A;
  document?: DocumentOptions;
  resolveNodeKind?: (context: NodeKindResolutionContext) => A | undefined;
  onNode?: (node: MdcxNode<string>) => MdcxNode<string> | null | undefined;
}

/** selects extension-aware syntax or pure CommonMark */
export type GrammarProfile = 'mdcx' | 'commonmark';

/** semantic namespace resolution input */
export interface NodeKindResolutionContext {
  readonly type: string;
  readonly form: 'block' | 'inline';
  readonly attributes: ReadonlyAttributes;
  readonly ref?: string;
  readonly defaultNodeKind?: string;
}

/** independent document defaults */
export interface DocumentOptions {
  kind?: string;
  type?: string;
  ref?: string;
  attributes?: Attributes;
}
