import type { NodePath } from '#tree';

import type { SourceRange } from '#types';

/**
 * Standard Schema v1 validator interface, copied from https://standardschema.dev
 * so any compliant library (Zod, Valibot, ArkType, ...) works without a dependency
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- the Standard Schema specification fixes this key
  readonly '~standard': StandardSchemaProps<Input, Output>;
}

/** Standard Schema v1 properties */
export interface StandardSchemaProps<Input = unknown, Output = Input> {
  readonly version: 1;
  readonly vendor: string;
  readonly validate: (
    value: unknown,
  ) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>;
  // `| undefined` is kept as in the specification so validators typed under exactOptionalPropertyTypes still match
  readonly types?: StandardSchemaTypes<Input, Output> | undefined;
}

/** Standard Schema v1 static type carrier */
export interface StandardSchemaTypes<Input = unknown, Output = Input> {
  readonly input: Input;
  readonly output: Output;
}

/** Standard Schema v1 validation result */
export type StandardSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: readonly StandardSchemaIssue[] };

/** Standard Schema v1 issue */
export interface StandardSchemaIssue {
  readonly message: string;
  // `| undefined` is kept as in the specification so validators typed under exactOptionalPropertyTypes still match
  readonly path?:
    | ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>
    | undefined;
}

/**
 * `kind:type` node selector; `common` is the native namespace and `*` matches
 * any namespace or any type, e.g. `common:paragraph`, `acme:card`, `acme:*`, `*:*`
 */
export type NodeSelector = `${string}:${string}`;

/** per-attribute validators keyed by attribute name */
export type AttributeValidators = Readonly<Record<string, StandardSchemaV1>>;

/** rule constraining every node matched by one selector */
export interface NodeRule {
  /** true requires a `ref`, false forbids one, a pattern requires a matching one */
  readonly ref?: boolean | RegExp;
  /** one validator for the whole attribute object, or one validator per attribute */
  readonly attributes?: StandardSchemaV1 | AttributeValidators;
  /** whether attributes without a per-attribute validator are allowed (default true) */
  readonly additionalAttributes?: boolean;
  /** ordered content model for `children`; omit to allow any children */
  readonly children?: readonly ChildPattern[];
}

/** one step of a content model: a selector matching exactly one child, or a repeated group */
export type ChildPattern = NodeSelector | ChildRepetition;

/** a run of consecutive children matching any of the selectors */
export interface ChildRepetition {
  readonly node: NodeSelector | readonly NodeSelector[];
  /** fewest matching children (default 0) */
  readonly min?: number;
  /** most matching children (default unbounded) */
  readonly max?: number;
}

/** content-model schema checked by `Mdcx.validate()` */
export interface MdcxSchema {
  /** selectors the document root must match */
  readonly root?: NodeSelector | readonly NodeSelector[];
  /** rules keyed by selector; the most specific matching selector applies */
  readonly nodes?: Readonly<Record<NodeSelector, NodeRule>>;
  /** whether nodes matched by no rule are allowed (default) or reported */
  readonly unknown?: 'allow' | 'reject';
}

/** stable machine-readable validation failure categories */
export type ValidationErrorCode =
  /** the document does not conform to the schema */
  | 'MDCX_SCHEMA_VIOLATION'
  /** the schema itself is malformed or uses an unsupported validator */
  | 'MDCX_SCHEMA_INVALID';

/** one schema violation located in the document */
export interface ValidationIssue {
  /** human-readable explanation */
  readonly message: string;
  /** structural path to the offending node */
  readonly path: NodePath;
  /** `kind:type` of the offending node */
  readonly selector: string;
  /** reference of the offending node, when it has one */
  readonly ref?: string;
  /** attribute path below `attributes`, for attribute violations */
  readonly attribute?: readonly PropertyKey[];
  /** source range of the offending node, when known */
  readonly range?: SourceRange;
}
