import { diff } from '#diff';
import { select } from '#select';
import { stringify } from '#stringify';

import { validateTree, walk } from '#tree';
import { validateDocument } from '#validate';

import type { NodeMatch, NodeQuery } from '#selector/types';

import type { StringifyOptions } from '#stringifier/types';

import type { DeepReadonly, MdcxNode, MdcxRoot, NativeNode } from '#types';

import type { Diff } from '#types/diff';

import type { ValidationError } from '#validator/errors';
import type { ValidatedRoot } from '#validator/inference';
import type { MdcxSchema } from '#validator/types';

/** identity index from reference to the nodes carrying it in each namespace */
type IdentityIndex<A extends string> = Map<string, Map<string, MdcxNode<A>>>;

/** reads the private tree of a document; assigned by the class static block */
let readRoot: <A extends string>(document: Mdcx<A>) => MdcxRoot<A>;

/**
 * immutable MDCX document wrapping one validated plain-JSON semantic tree
 * @template A application namespaces the tree may use
 * @template R root type proven so far; narrowed by `validate()`
 */
export class Mdcx<A extends string = never, R = MdcxRoot<A>> {
  static {
    readRoot = (document) => document.#ast;
  }

  readonly #ast: MdcxRoot<A>;

  #identities?: IdentityIndex<A>;

  /**
   * validates and captures a detached, deeply frozen snapshot of a document tree
   * @param ast plain-object semantic document
   */
  constructor(ast: MdcxRoot<A>) {
    validateTree(ast);
    this.#ast = deepFreeze(structuredClone(ast));
  }

  /**
   * restores a document from its JSON export
   * @param json plain-JSON document tree, such as the output of `json()`
   * @returns the validated document
   */
  public static fromJson<A extends string = never>(json: unknown): Mdcx<A> {
    // the constructor validates the tree before cloning it
    return new Mdcx(json as MdcxRoot<A>);
  }

  /**
   * exports the semantic tree as plain JSON
   * @returns a detached mutable copy of the document tree
   */
  public json(): R {
    return structuredClone(this.#ast) as R;
  }

  /**
   * supports `JSON.stringify(document)` by emitting the semantic tree
   * @returns a detached mutable copy of the document tree
   */
  public toJSON(): R {
    return this.json();
  }

  /**
   * looks up a node by its persistent reference
   * @param ref reference written as `#ref` in the source
   * @param kind namespace to search; omit to search every namespace
   * @returns a read-only view of the node, or undefined when no node carries the reference
   * @throws {RangeError} when `kind` is omitted and several namespaces share the reference
   */
  public get(
    ref: string,
    kind: 'common',
  ): DeepReadonly<NativeNode<A>> | undefined;
  public get(ref: string, kind?: string): DeepReadonly<MdcxNode<A>> | undefined;
  public get(
    ref: string,
    kind?: string,
  ): DeepReadonly<MdcxNode<A>> | undefined {
    this.#identities ??= indexIdentities(this.#ast);
    const namespaces = this.#identities.get(ref);

    if (kind !== undefined) {
      return namespaces?.get(kind) as DeepReadonly<MdcxNode<A>> | undefined;
    }

    if (namespaces !== undefined && namespaces.size > 1) {
      throw new RangeError(
        `Reference "${ref}" exists in several namespaces (${[...namespaces.keys()].join(', ')}); pass a kind to choose one.`,
      );
    }

    return namespaces?.values().next().value as
      | DeepReadonly<MdcxNode<A>>
      | undefined;
  }

  /**
   * selects nodes by type, reference, span, attributes, section, row and scope
   * @param query node-level criteria, all of which must hold
   * @returns read-only matches with paths and source ranges, in document order
   */
  public select(query: NodeQuery): Array<NodeMatch<A>> {
    return select(this.#ast, query);
  }

  /**
   * checks the document against a content-model schema
   * @param schema root selectors, per-selector rules, and the unknown-node policy
   * @returns this same document, typed with the root shape the schema proves
   * @throws {ValidationError} MDCX_SCHEMA_VIOLATION listing every violation, or
   *   MDCX_SCHEMA_INVALID when the schema itself is malformed
   */
  public validate<const S extends MdcxSchema>(
    schema: S,
  ): Mdcx<A, ValidatedRoot<A, R, S>> {
    validateDocument(this.#ast, schema);

    return this as unknown as Mdcx<A, ValidatedRoot<A, R, S>>;
  }

  /**
   * serializes the document with default output options
   * @returns MDCX source with the default `includes` selection, which omits kind and type selectors
   */
  public toString(): string {
    return this.stringify();
  }

  /**
   * serializes the document
   * @param options profile, closing-marker and `includes` output controls
   * @returns MDCX source with the selected metadata
   */
  public stringify(options?: StringifyOptions): string {
    return stringify(this.#ast, options);
  }

  /**
   * compares this document against an edited snapshot
   * @param target edited document or plain tree
   * @returns snapshot-relative semantic changes and their counts
   */
  public diff(target: Mdcx<string> | MdcxRoot<string>): Diff {
    return diff(this.#ast, target);
  }
}

/**
 * unwraps a document object to its semantic tree without copying it
 * @param input document object or plain tree
 * @returns the plain semantic tree, frozen when the input is a document object
 */
export function toRoot<A extends string>(
  input: Mdcx<A> | MdcxRoot<A>,
): MdcxRoot<A> {
  return input instanceof Mdcx ? readRoot(input) : input;
}

/**
 * indexes every referenced node by reference and namespace
 * @param root validated document tree whose identities are unique
 * @returns reference to namespace to node lookup
 */
function indexIdentities<A extends string>(
  root: MdcxRoot<A>,
): IdentityIndex<A> {
  const index: IdentityIndex<A> = new Map();

  walk(root, ({ node }) => {
    if (node.ref === undefined) {
      return;
    }

    const namespaces = index.get(node.ref) ?? new Map<string, MdcxNode<A>>();
    namespaces.set(node.kind ?? 'common', node as MdcxNode<A>);
    index.set(node.ref, namespaces);
  });

  return index;
}

/**
 * freezes a freshly cloned JSON tree in place
 * @param value detached plain-JSON value
 * @returns the same value, deeply frozen
 */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }

  return value;
}
