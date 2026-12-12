/** a line holding nothing but container prefixes */
const BLANK_LINE = /^[ \t>]*$/;

/**
 * finds the start of the line containing an offset
 * @param text complete source
 * @param offset any offset in the line, never inside a `\r\n` pair
 * @returns offset of the first character of the line
 */
export function findLineStart(text: string, offset: number): number {
  let cursor = offset;

  while (cursor > 0 && !isLineBreak(text.charAt(cursor - 1))) {
    cursor--;
  }

  return cursor;
}

/**
 * finds the end of the line containing an offset, before its line break
 * @param text complete source
 * @param offset any offset in the line
 * @returns offset of the line break, or the source length
 */
export function findLineEnd(text: string, offset: number): number {
  let cursor = offset;

  while (cursor < text.length && !isLineBreak(text.charAt(cursor))) {
    cursor++;
  }

  return cursor;
}

/**
 * moves past one whole line break
 * @param text complete source
 * @param offset offset of a line break or the source end
 * @returns offset after the line break
 */
export function skipLineBreak(text: string, offset: number): number {
  if (text.startsWith('\r\n', offset)) {
    return offset + 2;
  }

  return isLineBreak(text.charAt(offset)) ? offset + 1 : offset;
}

/**
 * moves back over the whole line break that ends the previous line
 * @param text complete source
 * @param offset start of a line after the first
 * @returns offset of the previous line's break
 */
function skipLineBreakBack(text: string, offset: number): number {
  const isCrlf = offset >= 2 && text.startsWith('\r\n', offset - 2);

  return offset - (isCrlf ? 2 : 1);
}

/**
 * checks whether a line holds nothing but container prefixes
 * @param line line text without its line break
 * @returns whether the line is blank
 */
export function isBlankLine(line: string): boolean {
  return BLANK_LINE.test(line);
}

/**
 * moves past blank lines that follow a line start
 * @param text complete source
 * @param offset start of a line
 * @returns start of the first non-blank line, or the source end
 */
export function skipBlankLines(text: string, offset: number): number {
  let cursor = offset;

  while (cursor < text.length) {
    const lineEnd = findLineEnd(text, cursor);

    if (!isBlankLine(text.slice(cursor, lineEnd))) {
      break;
    }

    cursor = skipLineBreak(text, lineEnd);
  }

  return cursor;
}

/**
 * moves back over blank lines that precede a line start
 * @param text complete source
 * @param offset start of a line
 * @returns start of the earliest blank line in the run before the offset
 */
export function skipBlankLinesBack(text: string, offset: number): number {
  let cursor = offset;

  while (cursor > 0) {
    const lineEnd = skipLineBreakBack(text, cursor);
    const lineStart = findLineStart(text, lineEnd);

    if (!isBlankLine(text.slice(lineStart, lineEnd))) {
      break;
    }

    cursor = lineStart;
  }

  return cursor;
}

/**
 * finds the start of the spaces and tabs that end the text before an offset
 * @param text complete source
 * @param offset offset after the spaces
 * @returns offset of the first of them, or the offset itself without any
 */
export function skipSpacesBack(text: string, offset: number): number {
  let cursor = offset;

  while (cursor > 0 && [' ', '\t'].includes(text.charAt(cursor - 1))) {
    cursor -= 1;
  }

  return cursor;
}

/**
 * checks whether a character breaks a line
 * @param character one character
 * @returns whether it is `\n` or `\r`
 */
function isLineBreak(character: string): boolean {
  return character === '\n' || character === '\r';
}
