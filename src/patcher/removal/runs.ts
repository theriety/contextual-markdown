import { PatchError } from '../errors';
import { getLayout } from '../layout';
import {
  findLineEnd,
  findLineStart,
  isBlankLine,
  skipSpacesBack,
} from '../lines';
import { widenRemoval } from '../removal';
import { getParentPath, lastTarget, locateNode, positionOf } from '../targets';

import type { ResolvedEdit } from '../plan';
import type { PatchSource, PlannedSplice } from '../types';

/**
 * merges removals of one parent's children that touch, or that only spaces
 * on one line of inline content separate, so the source between and around
 * them is owned once, and widens a removal of every item of a list
 * @param source parsed original source
 * @param removals resolved remove edits
 * @param placed keys of the parents the batch places content in
 * @returns one removal per merged run, attributed to its first edit
 * @throws {PatchError} `ambiguous` when two removals name one node
 */
export function mergeRemovals(
  source: PatchSource,
  removals: readonly ResolvedEdit[],
  placed: ReadonlySet<string>,
): ResolvedEdit[] {
  const sorted = [...removals].sort(
    (left, right) =>
      parentOf(left).localeCompare(parentOf(right)) ||
      firstOf(left) - firstOf(right),
  );
  const merged = sorted.reduce<ResolvedEdit[]>((runs, removal) => {
    const previous = runs.at(-1);

    if (
      previous === undefined ||
      parentOf(previous) !== parentOf(removal) ||
      !isJoined(source.text, previous, removal)
    ) {
      return [...runs, removal];
    }

    if (firstOf(removal) <= lastOf(previous)) {
      throw new PatchError(
        'ambiguous',
        'Two removals in one batch name the same node.',
        Math.max(previous.index, removal.index),
      );
    }

    const between = Array.from(
      { length: firstOf(removal) - lastOf(previous) - 1 },
      (_, offset) =>
        locateNode(source, [
          ...getParentPath(removal.targets[0].path),
          'children',
          lastOf(previous) + offset + 1,
        ]),
    );

    return [
      ...runs.slice(0, -1),
      {
        ...previous,
        index: Math.min(previous.index, removal.index),
        targets: [...previous.targets, ...between, ...removal.targets],
      },
    ];
  }, []);

  return merged.map((removal) => ({
    ...removal,
    targets: widenRemoval(source, removal.targets, placed),
  }));
}

/**
 * keys the parent of a removal's targets
 * @param removal resolved remove edit
 * @param removal.targets the removed sibling run
 * @returns a string equal for removals of one parent's children
 */
function parentOf({ targets }: ResolvedEdit): string {
  return JSON.stringify(getParentPath(targets[0].path));
}

/**
 * reads the position of a removal's first target among its siblings
 * @param removal resolved remove edit
 * @param removal.targets the removed sibling run
 * @returns the position
 */
function firstOf({ targets }: ResolvedEdit): number {
  return positionOf(targets[0].path);
}

/**
 * reads the position of a removal's last target among its siblings
 * @param removal resolved remove edit
 * @param removal.targets the removed sibling run
 * @returns the position
 */
function lastOf({ targets }: ResolvedEdit): number {
  return positionOf(lastTarget(targets).path);
}

/**
 * checks whether a later removal of the same parent's children joins an
 * earlier one: it touches or overlaps it, only spaces on one line of inline
 * content lie between them, or the two are alone on consecutive lines
 * @param text complete source
 * @param previous the earlier removal
 * @param removal the later removal
 * @returns whether the two remove one run
 */
function isJoined(
  text: string,
  previous: ResolvedEdit,
  removal: ResolvedEdit,
): boolean {
  const start = previous.targets[0].start;
  const end = lastTarget(removal.targets).end;
  const between = text.slice(
    lastTarget(previous.targets).end,
    removal.targets[0].start,
  );
  // runs alone on consecutive lines join across the line break
  const isLines =
    /^[ \t]*(?:\r\n|\r|\n)[ \t>]*$/.test(between) &&
    (firstOf(previous) === 0 ||
      isBlankLine(text.slice(findLineStart(text, start), start))) &&
    /^[ \t]*$/.test(text.slice(end, findLineEnd(text, end)));

  return (
    firstOf(removal) <= lastOf(previous) + 1 ||
    (getLayout(removal.targets[0].node) === 'phrasing' &&
      (/^[ \t]*$/.test(between) || isLines))
  );
}

/** a merged removal with its planned splice */
export type PlannedRemoval = ResolvedEdit & { readonly splice: PlannedSplice };

/** the source of a batch and the parent each structural edit changes */
export interface Place {
  /** complete source */
  readonly text: string;
  /** key of the parent whose children each structural edit changes, by edit position */
  readonly parents: ReadonlyMap<number, string>;
}

/** an inline removal's splice and the other splices fitted to it */
interface Fitted {
  readonly splice: PlannedSplice;
  readonly rest: PlannedSplice[];
}

/**
 * fits the other splices of a batch to each inline removal beside them
 * @param removals merged removals with their splices
 * @param others splices of replacements, insertions and text edits
 * @param place the source and the parent each structural edit changes
 * @returns every splice, fitted together
 */
export function fitRemovals(
  removals: readonly PlannedRemoval[],
  others: readonly PlannedSplice[],
  place: Place,
): PlannedSplice[] {
  const fitted = removals.reduce<{
    removed: readonly PlannedSplice[];
    edits: readonly PlannedSplice[];
  }>(
    ({ removed, edits }, removal) => {
      const { splice, rest } =
        getLayout(removal.targets[0].node) === 'phrasing'
          ? fitRemoval(removal, edits, place)
          : { splice: removal.splice, rest: edits };

      return { removed: [...removed, splice], edits: rest };
    },
    { removed: [], edits: others },
  );

  return [...fitted.removed, ...fitted.edits];
}

/**
 * fits the splices beside an inline removal to it: an insertion among the
 * removed nodes' siblings at the removal takes their place, between the
 * spaces they had, and a text edit or replacement over the spaces the removal
 * takes ends the removal there, losing the spaces it writes towards the
 * removed nodes instead
 * @param removal merged inline removal with its splice
 * @param others the batch's other splices
 * @param place the source and the parent each structural edit changes
 * @returns the removal's splice and the other splices, fitted
 */
function fitRemoval(
  removal: PlannedRemoval,
  others: readonly PlannedSplice[],
  place: Place,
): Fitted {
  const { splice, targets } = removal;
  const { text } = place;
  const core = { start: targets[0].start, end: lastTarget(targets).end };
  const anchored = anchorInsertions(removal, others, place.parents);

  const yielded = anchored ?? yieldLine(removal, others, text);

  if (yielded !== undefined) {
    return yielded;
  }

  // only spaces give way; a removal that takes its line keeps it
  if (
    !/^[ \t]*$/.test(
      text.slice(splice.start, core.start) + text.slice(core.end, splice.end),
    )
  ) {
    return { splice, rest: [...others] };
  }

  const before = others.filter(
    ({ start, end }) =>
      start < end &&
      splice.start < core.start &&
      end >= splice.start &&
      end <= core.start,
  );
  const after = others.filter(
    ({ start, end }) =>
      start < end &&
      splice.end > core.end &&
      start >= core.end &&
      start <= splice.end,
  );

  return {
    splice: {
      ...splice,
      start: Math.max(splice.start, ...before.map(({ end }) => end)),
      end: Math.min(splice.end, ...after.map(({ start }) => start)),
    },
    rest: others.map((other) =>
      fitEdge(other, {
        text,
        isStart:
          after.includes(other) &&
          isLineStart(
            text.slice(findLineStart(text, splice.start), splice.start),
          ),
        isEnd:
          before.includes(other) &&
          /^[ \t]*$/.test(
            text.slice(splice.end, findLineEnd(text, splice.end)),
          ),
      }),
    ),
  };
}

/**
 * trims the spaces a splice beside a removal would leave at its line's edge,
 * as spaces there are not content; elsewhere they are the user's
 * @param other splice beside the removal
 * @param edge the source and which line edges the splice meets
 * @param edge.text original source
 * @param edge.isStart whether the splice opens its line's content
 * @param edge.isEnd whether the splice ends its line's content
 * @returns the fitted splice, which also takes the spaces before it when it ends the line writing nothing
 */
function fitEdge(
  other: PlannedSplice,
  edge: { text: string; isStart: boolean; isEnd: boolean },
): PlannedSplice {
  const trimmed = trimSpaces(other.text, edge);

  return edge.isEnd && trimmed === ''
    ? { ...other, start: skipSpacesBack(edge.text, other.start), text: '' }
    : { ...other, text: trimmed };
}

/** one prefix a line may open with: blank space, quote markers, a list marker or an ATX heading opener */
const PREFIX = /^(?:[ \t>]+|[-+*][ \t]|\d{1,9}[.)][ \t]|#{1,6}[ \t])/;

/**
 * tells whether the text before an offset on its line holds no content, only
 * blank space and the prefixes of the containers and heading the line opens
 * @param prefix text from the line start to the offset
 * @returns whether content written at the offset starts the line's content
 */
function isLineStart(prefix: string): boolean {
  const match = PREFIX.exec(prefix);

  return (
    prefix === '' ||
    (match !== null && isLineStart(prefix.slice(match[0].length)))
  );
}

/**
 * puts the insertions among a removed inline run's siblings at its place
 * into that place: the removal keeps the spaces around the run, and each
 * insertion goes before the run when it went before the first removed node's
 * end, and after it otherwise
 * @param removal merged inline removal with its splice
 * @param others the batch's other splices
 * @param parents key of the parent each structural edit changes, by edit position
 * @returns the fitted splices, or nothing without such an insertion
 */
function anchorInsertions(
  removal: PlannedRemoval,
  others: readonly PlannedSplice[],
  parents: ReadonlyMap<number, string>,
): Fitted | undefined {
  const { splice, targets } = removal;
  const core = { start: targets[0].start, end: lastTarget(targets).end };
  const insertions = others.filter(
    ({ start, end, edit }) =>
      start === end &&
      start >= splice.start &&
      start <= splice.end &&
      parents.get(edit) === parents.get(removal.index),
  );

  return insertions.length === 0
    ? undefined
    : {
        splice: { ...splice, ...core },
        rest: [
          ...others.filter((other) => !insertions.includes(other)),
          ...insertions.map((insertion) => {
            // one beside an inner node of a merged run takes that node's place
            const offset =
              insertion.start < targets[0].end ? core.start : core.end;

            return { ...insertion, start: offset, end: offset };
          }),
        ],
      };
}

/**
 * lets the insertions of other parents that fall in a removed line, such as
 * a block inserted after the paragraph, list item or blockquote the line
 * ends, keep their place: the removal takes the line break before the line
 * instead of the one after it, and ends at the removed nodes' end, where
 * the insertions go
 * @param removal merged inline removal with its splice
 * @param others the batch's other splices
 * @param text complete source
 * @returns the fitted splices, or nothing without such an insertion
 */
function yieldLine(
  removal: PlannedRemoval,
  others: readonly PlannedSplice[],
  text: string,
): Fitted | undefined {
  const { splice, targets } = removal;
  const core = { start: targets[0].start, end: lastTarget(targets).end };
  // the removed line may end in spaces, which its block's extent can include
  const tail = /^([ \t]*)(?:\r\n|\r|\n)?$/.exec(
    text.slice(core.end, splice.end),
  );
  const end = core.end + (tail?.[1]?.length ?? 0);
  // only an insertion that ends the removed line's block moves; one after the
  // line break, such as before the next sibling block, is written for there
  const insertions = others.filter(
    ({ start, end: stop }) =>
      start === stop && start >= core.end && start <= end,
  );
  const lineBreak = /(?:\r\n|\r|\n)$/.exec(text.slice(0, splice.start))?.[0];
  const isLine =
    /^[ \t>]*$/.test(text.slice(splice.start, core.start)) && tail !== null;

  return insertions.length === 0 || lineBreak === undefined || !isLine
    ? undefined
    : {
        splice: { ...splice, start: splice.start - lineBreak.length, end },
        rest: others.map((other) =>
          insertions.includes(other) ? { ...other, start: end, end } : other,
        ),
      };
}

/**
 * trims the spaces and tabs at the requested ends of a replacement
 * @param text replacement text
 * @param ends which ends to trim
 * @param ends.isStart whether to trim the start
 * @param ends.isEnd whether to trim the end
 * @returns the trimmed text
 */
function trimSpaces(
  text: string,
  ends: { isStart: boolean; isEnd: boolean },
): string {
  const start = ends.isStart ? text.search(/[^ \t]|$/) : 0;
  const end = ends.isEnd ? skipSpacesBack(text, text.length) : text.length;

  return text.slice(start, Math.max(start, end));
}
