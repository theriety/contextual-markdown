import type {
  ApplicationNode,
  ApplicationRoot,
  CustomBlock,
  CustomInline,
  MdcxNode,
  NativeNode,
} from '#types';

import type { ChildPattern, MdcxSchema, NodeSelector } from './types';

/**
 * the document root type a schema proves once validation succeeds: root
 * members the root selectors exclude are dropped, and the fields declared by
 * the exact-selector rule replace the previous field types; without a `root`
 * selector the type is unchanged
 */
export type ValidatedRoot<
  A extends string,
  R,
  S extends MdcxSchema,
> = S extends { readonly root: infer Root }
  ? NarrowRoot<A, R, S, ListedSelector<Root>>
  : R;

/** narrows each root member that one of the selectors can match */
type NarrowRoot<
  A extends string,
  R,
  S extends MdcxSchema,
  Selector,
> = Selector extends NodeSelector
  ? R extends unknown
    ? [R & SelectorFields<Selector>] extends [never]
      ? never
      : Simplify<
          Override<
            R,
            SelectorFields<Selector> & RuleShape<A, S, RuleFor<S, Selector>>
          >
        >
    : never
  : never;

/** the node shape a schema proves for one selector, recursing into children */
type SchemaNode<
  A extends string,
  S extends MdcxSchema,
  Selector,
> = Selector extends NodeSelector
  ? Simplify<
      Override<SelectorNode<A, Selector>, RuleShape<A, S, RuleFor<S, Selector>>>
    >
  : never;

/** the canonical non-root node union one selector can match */
type SelectorNode<
  A extends string,
  Selector extends NodeSelector,
> = Selector extends `*:*`
  ? MdcxNode<A>
  : Selector extends `common:*`
    ? NativeNode<A>
    : Selector extends `common:${infer Type}`
      ? Extract<NativeNode<A>, { type: Type }>
      : Selector extends `*:${infer Type}`
        ? Extract<NativeNode<A>, { type: Type }> | TypedApplicationNode<A, Type>
        : Selector extends `${infer Kind}:*`
          ? Override<
              Exclude<ApplicationNode<A>, ApplicationRoot<A>>,
              { kind: Kind }
            >
          : Selector extends `${infer Kind}:${infer Type}`
            ? Override<TypedApplicationNode<A, Type>, { kind: Kind }>
            : never;

/** non-root application nodes classified as one type: retained native shapes or named forms */
type TypedApplicationNode<A extends string, Type extends string> =
  | Extract<ApplicationNode<A>, { type: Type }>
  | Override<CustomBlock<A> | CustomInline<A>, { type: Type }>;

/** the `kind` and `type` a selector fixes, ignoring wildcards and the native namespace */
type SelectorFields<Selector extends NodeSelector> =
  Selector extends `${infer Kind}:${infer Type}`
    ? (Kind extends '*' | 'common' ? unknown : { kind: Kind }) &
        (Type extends '*' ? unknown : { type: Type })
    : unknown;

/**
 * the rule registered under exactly this selector, if any; a wildcard selector
 * proves no rule fields, because a more specific rule may apply to each node
 */
type RuleFor<
  S extends MdcxSchema,
  Selector extends NodeSelector,
> = Selector extends `${string}*${string}`
  ? unknown
  : S extends { readonly nodes: infer Nodes }
    ? Selector extends keyof Nodes
      ? Nodes[Selector]
      : unknown
    : unknown;

/** fields a rule proves */
type RuleShape<A extends string, S extends MdcxSchema, Rule> = RefShape<Rule> &
  AttributesShape<Rule> &
  ChildrenShape<A, S, Rule>;

/** a required or matched reference is present */
type RefShape<Rule> = Rule extends { readonly ref: true | RegExp }
  ? { ref: string }
  : unknown;

/** attributes typed by the validator inputs */
type AttributesShape<Rule> = Rule extends {
  readonly attributes: infer Validators;
}
  ? OptionalWhenEmpty<
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Standard Schema specification fixes this key
      Validators extends { readonly '~standard': unknown }
        ? InputOf<Validators>
        : KeyedInput<Validators>
    >
  : unknown;

/** children restricted to the selectors the content model names */
type ChildrenShape<
  A extends string,
  S extends MdcxSchema,
  Rule,
> = Rule extends {
  readonly children: infer Patterns extends readonly ChildPattern[];
}
  ? { children: Array<SchemaNode<A, S, PatternSelector<Patterns[number]>>> }
  : unknown;

/** attributes may be absent when an empty attribute object passes */
type OptionalWhenEmpty<Input> = object extends Input
  ? { attributes?: Input }
  : { attributes: Input };

/** per-attribute inputs; attributes whose validator accepts undefined are optional */
type KeyedInput<Validators> = Simplify<
  {
    -readonly [Key in keyof Validators as undefined extends InputOf<
      Validators[Key]
    >
      ? never
      : Key]: InputOf<Validators[Key]>;
  } & {
    -readonly [Key in keyof Validators as undefined extends InputOf<
      Validators[Key]
    >
      ? Key
      : never]?: InputOf<Validators[Key]>;
  }
>;

/** the input type a Standard Schema validator accepts */
type InputOf<Validator> = Validator extends {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- the Standard Schema specification fixes this key
  readonly '~standard': { readonly types?: infer Types };
}
  ? NonNullable<Types> extends { readonly input: infer Input }
    ? Input
    : unknown
  : unknown;

/** the selectors one content-model step names */
type PatternSelector<Pattern> = Pattern extends NodeSelector
  ? Pattern
  : Pattern extends { readonly node: infer Selectors }
    ? ListedSelector<Selectors>
    : never;

/** one selector or each selector of a list */
type ListedSelector<Selectors> =
  Selectors extends ReadonlyArray<infer Selector> ? Selector : Selectors;

/** replaces fields of each union member while keeping the others */
type Override<Base, Shape> = Base extends unknown
  ? Omit<Base, keyof Shape> & Shape
  : never;

/** flattens an intersection into one object type for readable hovers */
type Simplify<T> = T extends unknown ? { [Key in keyof T]: T[Key] } : never;
