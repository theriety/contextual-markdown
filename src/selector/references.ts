import { getChildren } from '#tree';
import { isRecord } from '#tree/validation/record';

import { isTextBlock } from './text';

import type { MdcxNode } from '#types';

import type { RefersTo, Reference } from './types';

/** a ref target: the ref and the document named before its `#` */
interface Target {
  ref: string;
  document?: string;
}

/** the grammar of a ref */
const REF = /^\w[\w-]*$/u;

/** a URL scheme, which names a target outside the documents */
const SCHEME = /^[A-Za-z][\d+.A-Za-z-]*:/u;

/** fields a refersTo criterion may carry */
const REFERS_TO_FIELDS = new Set(['ref', 'document', 'attributes']);

/**
 * lists the refs a node points at
 * @param node node to read
 * @param carried refs the node's document carries
 * @param attributes attributes whose strings are all read as refs; omit to read any attribute naming a carried ref or a ref in a `.mdcx` document
 * @returns references through attributes in key order, then through links in a block's own text in text order
 */
export function listReferences(
  node: MdcxNode<string>,
  carried: ReadonlySet<string>,
  attributes?: readonly string[],
): Reference[] {
  const named = new Set(attributes);
  const fromAttributes = Object.entries(node.attributes ?? {})
    .filter(([name]) => attributes === undefined || named.has(name))
    .flatMap(([name, value]) =>
      listStrings(value)
        .map((text) =>
          attributes === undefined
            ? readCarriedTarget(text, carried)
            : (parseTarget(text) ?? readBareRef(text)),
        )
        .filter((target) => target !== undefined)
        .map(
          (target): Reference => ({
            ...target,
            via: 'attribute',
            attribute: name,
          }),
        ),
    );
  const fromLinks = isTextBlock(node)
    ? listLinks(getChildren(node)).flatMap((url) => {
        const target = parseTarget(url);

        return target === undefined || !isLocal(target)
          ? []
          : ({ ...target, via: 'link' } satisfies Reference);
      })
    : [];

  return [...fromAttributes, ...fromLinks];
}

/**
 * checks whether a node points at any of the refs a criterion names
 * @param node node to check
 * @param carried refs the node's document carries
 * @param refersTo criterion
 * @returns the references that satisfy the criterion
 */
export function findReferencesTo(
  node: MdcxNode<string>,
  carried: ReadonlySet<string>,
  refersTo: string | readonly string[] | RefersTo,
): Reference[] {
  const { ref, document, attributes } =
    typeof refersTo === 'string' || isRefList(refersTo)
      ? { ref: refersTo }
      : refersTo;
  const refs = new Set(typeof ref === 'string' ? [ref] : ref);

  return listReferences(node, carried, attributes).filter(
    (reference) =>
      refs.has(reference.ref) &&
      (document === undefined || reference.document === document),
  );
}

/**
 * checks the runtime shape of a refersTo criterion
 * @param value value to check
 * @returns whether the value is a ref, a list of refs, or a well-formed criterion
 */
export function isRefersTo(value: unknown): boolean {
  if (!isRecord(value)) {
    return isNonemptyString(value) || isRefList(value);
  }

  const { ref, document, attributes } = value;

  return (
    Object.keys(value).every((key) => REFERS_TO_FIELDS.has(key)) &&
    (isNonemptyString(ref) || isRefList(ref)) &&
    (document === undefined || isNonemptyString(document)) &&
    (attributes === undefined ||
      (Array.isArray(attributes) && attributes.every(isNonemptyString)))
  );
}

/**
 * checks for a list of refs
 * @param value value to check
 * @returns whether the value is an array of nonempty strings
 */
function isRefList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(isNonemptyString);
}

/**
 * checks for a nonempty string
 * @param value value to check
 * @returns whether the value is a nonempty string
 */
function isNonemptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

/**
 * lists the strings an attribute value holds itself or as array elements
 * @param value attribute value, of any type
 * @returns its strings, skipping other values
 */
function listStrings(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === 'string',
  );
}

/**
 * reads a string as a ref target only when it plainly names one: a ref, or
 * `#ref`, that the document carries, or a ref in an MDCX document
 * @param text attribute string
 * @param carried refs the document carries
 * @returns the target, or undefined for any other string
 */
function readCarriedTarget(
  text: string,
  carried: ReadonlySet<string>,
): Target | undefined {
  const target = parseTarget(text) ?? readBareRef(text);

  return target !== undefined &&
    (target.document === undefined ? carried.has(target.ref) : isLocal(target))
    ? target
    : undefined;
}

/**
 * checks whether a target names the same document or an MDCX document
 * @param target ref with the document before its `#`
 * @returns whether the target can name an MDCX node
 */
function isLocal(target: Target): boolean {
  return target.document === undefined || target.document.endsWith('.mdcx');
}

/**
 * reads a bare ref
 * @param text attribute string
 * @returns the target, or undefined when the string is not a ref
 */
function readBareRef(text: string): Target | undefined {
  return REF.test(text) ? { ref: text } : undefined;
}

/**
 * parses a link target naming a ref after `#`
 * @param url link target, such as `#T1` or `plan.mdcx#T1`
 * @returns the target, or undefined for a URL with a scheme or no ref
 */
function parseTarget(url: string): Target | undefined {
  const hash = url.lastIndexOf('#');
  const ref = url.slice(hash + 1);
  const document = url.slice(0, hash);

  return hash < 0 || SCHEME.test(url) || !REF.test(ref) || /\s/u.test(document)
    ? undefined
    : { ref, ...(document !== '' && { document }) };
}

/**
 * lists the targets of links among phrasing nodes
 * @param nodes phrasing nodes
 * @returns link targets in text order
 */
function listLinks(nodes: ReadonlyArray<MdcxNode<string>>): string[] {
  return nodes.flatMap((node) => [
    ...(node.type === 'link' && 'url' in node ? [node.url] : []),
    ...listLinks(getChildren(node)),
  ]);
}
