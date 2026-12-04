import { isThematic } from '../block';

import { trimSpace } from '../whitespace';

/** list-marker role and visual content indentation */
export interface ListMarker {
  ordered: boolean;
  start: number;
  delimiter: string;
  indent: number;
  content: number;
  markerEnd: number;
}

const TAB_WIDTH = 4;

/**
 * recognizes marker width and the bounded post-marker padding rule
 * @param text current line text
 * @returns the resolved list marker or null
 */
export function readMarker(text: string): ListMarker | null {
  const match = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]+|$)/.exec(text);

  if (!match || isThematic(text)) {
    return null;
  }

  const marker = match[0].trimEnd();
  const token = marker.trimStart();
  const indent = marker.length - token.length;
  const rawEnd = indent + token.length;
  let padding = 0;
  let end = rawEnd;

  while (text[end] === ' ' || text[end] === '\t') {
    padding +=
      text[end] === '\t' ? TAB_WIDTH - ((rawEnd + padding) % TAB_WIDTH) : 1;
    end++;
  }

  if (padding > TAB_WIDTH) {
    padding = 1;
    end = rawEnd + 1;
  }

  if (!trimSpace(text.slice(end))) {
    padding = 1;
  }

  return {
    ordered: token.length > 1,
    start: token.length > 1 ? Number(token.slice(0, -1)) : 1,
    delimiter: token.slice(-1),
    indent,
    content: rawEnd + padding,
    markerEnd: rawEnd,
  };
}
