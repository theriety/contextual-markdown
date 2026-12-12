import { toRoot } from '#mdcx';
import { parse, parseWithExtents } from '#parse';

import { planPatch } from '#patcher/plan';
import { verify } from '#patcher/verification';

import type {
  PatchEdit,
  PatchOptions,
  PatchResult,
  PatchSource,
  Splice,
} from '#patcher/types';

import type { ParsedNamespace } from '#types';

/**
 * edits MDCX source by node position, leaving every byte outside the edited extents unchanged
 * @param source original MDCX source
 * @param edits edits applied together to the original source; each target is resolved against it
 * @param options strict parser configuration for both parses, and an optional schema the result must satisfy
 * @returns the patched source and its parsed document
 * @throws {TypeError} when the edits are not an array or an edit is malformed
 * @throws {Error} a `PatchError` when an edit cannot be written in place or its result parses differently, a `ParseError` when the source or the patched source does not parse, or a `ValidationError` when the patched document violates the schema
 */
export function patch<const A extends string = never>(
  source: string,
  edits: readonly PatchEdit[],
  options: PatchOptions<A> = {},
): PatchResult<ParsedNamespace<A>> {
  const { schema, ...parseOptions } = options;
  const {
    document: original,
    extents,
    definitions,
    readInline,
  } = parseWithExtents(source, parseOptions);
  const parsed: PatchSource = {
    text: source,
    root: toRoot(original),
    newline: /\r\n?|\n/.exec(source)?.[0] ?? '\n',
    extents,
    definitions,
    readInline,
  };
  const plan = planPatch(parsed, edits);
  const text = applySplices(source, plan.splices);
  const document = parse(text, parseOptions);
  verify(parsed, plan, { text, root: toRoot(document) });

  if (schema !== undefined) {
    document.validate(schema);
  }

  return { source: text, document };
}

/**
 * applies splices from the end of the source backwards so earlier offsets stay valid
 * @param source original source
 * @param splices non-overlapping splices
 * @returns the edited source
 */
function applySplices(source: string, splices: readonly Splice[]): string {
  return [...splices]
    .sort((left, right) => right.start - left.start || right.end - left.end)
    .reduce(
      (text, { start, end, text: replacement }) =>
        `${text.slice(0, start)}${replacement}${text.slice(end)}`,
      source,
    );
}
