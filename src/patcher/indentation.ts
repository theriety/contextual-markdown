import { getLayout } from './layout';
import { findLineStart } from './lines';

import type { PatchSource, TargetNode } from './types';

/**
 * indents every line after the first, keeping blank lines free of trailing spaces
 * @param text content source
 * @param indent continuation indentation of the target's place
 * @param newline line break written in the source
 * @returns indented content
 */
export function indentLines(
  text: string,
  indent: string,
  newline: string,
): string {
  return text
    .split(newline)
    .map((line, index) =>
      index === 0 ? line : `${line === '' ? indent.trimEnd() : indent}${line}`,
    )
    .join(newline);
}

/**
 * reads the continuation indentation of a target's first line: the container
 * prefixes before it, with any list marker turned into spaces
 * @param source parsed source of the batch
 * @param target node whose indentation to read
 * @returns the indentation lines after the first need
 */
export function getIndent(source: PatchSource, target: TargetNode): string {
  const { text } = source;
  const prefix = text.slice(findLineStart(text, target.start), target.start);

  return getLayout(target.node) === 'phrasing'
    ? readContainerPrefix(prefix)
    : prefix.replace(/[^ \t>]/g, ' ');
}

/**
 * reads the container prefixes, indentation and blockquote markers, that open a line
 * @param prefix line text before a node
 * @returns the leading run of spaces, tabs and `>`
 */
export function readContainerPrefix(prefix: string): string {
  return prefix.slice(0, prefix.length - prefix.replace(/^[ \t>]*/, '').length);
}
