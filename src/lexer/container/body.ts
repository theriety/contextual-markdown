import { canInterruptParagraph } from '../block';
import { countIndentation, removeIndent } from '../indentation';
import { sliceView } from '../source';

import { trimSpace } from '../whitespace';

import { readMarker } from './marker';

import type { SourceLine } from '../types';

import type { ListInput } from './list';

import type { ListMarker } from './marker';

/** list item body before child blocks are recognized */
export interface ItemBody {
  body: SourceLine[];
  end: number;
  hasBlank: boolean;
  hasInternalBlank: boolean;
}

/**
 * gathers indented and lazy continuation lines with original source mappings
 * @param input first list-marker line and shared context
 * @param current recognized list marker
 * @param line first physical item line
 * @returns owned body and its next source boundary
 */
export function readBody(
  input: ListInput,
  current: ListMarker,
  line: SourceLine,
): ItemBody {
  const { lines, index } = input;
  const body: SourceLine[] = [
    {
      ...line,
      view: removeIndent(
        sliceView(line.view, current.markerEnd),
        current.content - current.markerEnd,
        current.markerEnd,
      ),
    },
  ];
  let end = index + 1;
  let hasBlank = false;
  let hasInternalBlank = false;

  for (let continuation = lines[end]; continuation; continuation = lines[end]) {
    const text = continuation.view.text;

    if (!trimSpace(text)) {
      body.push({
        ...continuation,
        view: removeIndent(continuation.view, current.content),
      });
      hasBlank = true;
      end++;
      continue;
    }

    if (hasBlank && !trimSpace(body[0]?.view.text)) {
      break;
    }

    if (countIndentation(text).columns >= current.content) {
      hasInternalBlank ||= hasBlank;
      body.push({
        ...continuation,
        view: removeIndent(continuation.view, current.content),
      });
    } else if (
      readMarker(text) ||
      hasBlank ||
      canInterruptParagraph(continuation.view, input.context)
    ) {
      break;
    } else {
      body.push(continuation);
    }

    hasBlank = false;
    end++;
  }

  while (body.length > 1 && !trimSpace(body.at(-1)?.view.text)) {
    body.pop();
  }

  return { body, end, hasBlank, hasInternalBlank };
}
