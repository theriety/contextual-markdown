/**
 * recognizes an inline HTML construct without interpreting its contents
 * @param source remaining inline source
 * @returns complete HTML spelling when valid
 */
export function readHtml(source: string): string | undefined {
  if (source.startsWith('<!--')) {
    if (source.startsWith('<!-->')) {
      return '<!-->';
    }

    return source.startsWith('<!--->')
      ? '<!--->'
      : findTerminator(source, '-->', '<!--'.length);
  }

  if (source.startsWith('<?')) {
    return findTerminator(source, '?>', 2);
  }

  if (source.startsWith('<![CDATA[')) {
    return findTerminator(source, ']]>', '<![CDATA['.length);
  }

  if (/^<![A-Z]+[ \t\n]/.test(source)) {
    return findTerminator(source, '>', 2);
  }

  return source.startsWith('</')
    ? /^<\/[A-Za-z][A-Za-z0-9-]*[ \t\n]*>/.exec(source)?.[0]
    : readOpeningTag(source);
}

/**
 * scans attribute boundaries and quote states in an opening tag
 * @param source remaining inline source
 * @returns valid complete tag
 */
function readOpeningTag(source: string): string | undefined {
  const name = /^<[A-Za-z][A-Za-z0-9-]*/.exec(source);

  if (!name) {
    return undefined;
  }

  let cursor = name[0].length;

  while (cursor < source.length) {
    const gap = findWhitespaceEnd(source, cursor);

    if (source[gap] === '>') {
      return source.slice(0, gap + 1);
    }

    if (source[gap] === '/' && source[gap + 1] === '>') {
      return source.slice(0, gap + 2);
    }

    if (gap === cursor) {
      return undefined;
    }

    const end = findAttributeEnd(source, gap);

    if (end === undefined) {
      return undefined;
    }

    cursor = end;
  }

  return undefined;
}

/**
 * scans a single HTML attribute and optional value
 * @param source remaining inline source
 * @param start attribute name boundary
 * @returns exclusive attribute boundary
 */
function findAttributeEnd(source: string, start: number): number | undefined {
  const name = /^[A-Za-z_:][A-Za-z0-9_.:-]*/.exec(source.slice(start));

  if (!name) {
    return undefined;
  }

  const end = start + name[0].length;
  const equals = findWhitespaceEnd(source, end);

  return source[equals] !== '='
    ? end
    : findAttributeValueEnd(source, findWhitespaceEnd(source, equals + 1));
}

/**
 * scans a quoted or unquoted HTML attribute value
 * @param source remaining inline source
 * @param start attribute value boundary
 * @returns exclusive value boundary
 */
function findAttributeValueEnd(
  source: string,
  start: number,
): number | undefined {
  const quote = source[start];

  if (quote === '"' || quote === "'") {
    const end = source.indexOf(quote, start + 1);

    return end < 0 ? undefined : end + 1;
  }

  let cursor = start;

  while (
    cursor < source.length &&
    !/[ \t\n"'=<>`]/.test(source.charAt(cursor))
  ) {
    cursor++;
  }

  return cursor === start ? undefined : cursor;
}

/**
 * finds an opaque HTML terminator
 * @param source remaining inline source
 * @param marker terminating marker
 * @param start minimum search boundary
 * @returns complete literal when terminated
 */
function findTerminator(
  source: string,
  marker: string,
  start: number,
): string | undefined {
  const end = source.indexOf(marker, start);

  return end < 0 ? undefined : source.slice(0, end + marker.length);
}

/**
 * consumes only HTML syntax whitespace
 * @param source remaining inline source
 * @param start whitespace boundary
 * @returns first non-whitespace boundary
 */
function findWhitespaceEnd(source: string, start: number): number {
  let cursor = start;

  while (/[ \t\n]/.test(source.charAt(cursor))) {
    cursor++;
  }

  return cursor;
}
