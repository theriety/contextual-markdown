import { readHtml as readInlineHtml } from '#syntax/inline/html';

import { removeIndent } from '../indentation';
import { getExtent } from '../source';

import { trimSpace } from '../whitespace';

import type { BlockResult, FenceState } from '../block';

import type { BlockSource } from '../types';

const BLOCK_HTML_TAGS = new Set(
  'address article aside base basefont blockquote body caption center col colgroup dd details dialog dir div dl dt fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hr html iframe legend li link main menu menuitem nav noframes ol optgroup option p param search section summary table tbody td tfoot th thead title tr track ul'.split(
    ' ',
  ),
);

/**
 * recognizes legal fences and keeps all nonmatching closers opaque
 * @param source existing current line and its source context
 * @returns the resolved opaque code event or null
 */
export function readFence(source: BlockSource): BlockResult | null {
  const { lines, index, line } = source;
  const match = /^ {0,3}(?:`{3,}|~{3,})/.exec(line.view.text);

  if (!match) {
    return null;
  }

  const run = match[0].trimStart();
  const suffix = line.view.text.slice(match[0].length);
  const marker = run.startsWith('`') ? '`' : '~';

  if (marker === '`' && suffix.includes('`')) {
    return null;
  }

  const state: FenceState = {
    marker,
    length: run.length,
    openingIndent: match[0].length - run.length,
  };
  const body: string[] = [];
  let end = index + 1;

  for (let current = lines[end]; current; current = lines[end]) {
    if (isFenceCloser(current.view.text, state)) {
      end++;
      break;
    }

    body.push(removeIndent(current.view, state.openingIndent).text);
    end++;
  }

  const information = trimSpace(suffix);
  const lang = /^[^ \t]+/.exec(information)?.[0];
  const meta = lang ? trimSpace(information.slice(lang.length)) : '';

  return {
    event: {
      type: 'code',
      value: body.join('\n'),
      lang: lang ?? null,
      meta: meta || null,
      view: getExtent(lines, index, end),
    },
    next: end,
  };
}

/**
 * scans one opaque HTML block
 * @param source existing current line and its source context
 * @param canInterrupt whether the HTML start interrupts a paragraph
 * @returns the resolved opaque HTML event or null
 */
export function readHtml(
  source: BlockSource,
  canInterrupt: boolean,
): BlockResult | null {
  const { lines, index, line } = source;
  const closer = readHtmlStart(line.view.text, canInterrupt);

  if (!closer) {
    return null;
  }

  let end = index;

  for (let current = lines[end]; current; current = lines[end]) {
    const text = current.view.text;

    if (closer.source === '^$' && !trimSpace(text)) {
      break;
    }

    end++;

    if (closer.source !== '^$' && closer.test(text)) {
      break;
    }
  }

  return {
    event: {
      type: 'html',
      value: lines
        .slice(index, end)
        .map((part) => part.view.text)
        .join('\n'),
      view: getExtent(lines, index, end),
    },
    next: end,
  };
}

/**
 * resolves CommonMark HTML block start classes
 * @param text current line text
 * @param canInterrupt whether the HTML start interrupts a paragraph
 * @returns the resolved HTML termination rule or null
 */
export function readHtmlStart(
  text: string,
  canInterrupt: boolean,
): RegExp | null {
  const input = text.replace(/^ {0,3}/, '');
  const raw = /^<(script|pre|style|textarea)(?:[ \t>]|$)/i.exec(input);

  if (raw) {
    return new RegExp('</' + raw[1] + '>', 'i');
  }

  if (input.startsWith('<!--')) {
    return /-->/;
  }

  if (input.startsWith('<?')) {
    return /\?>/;
  }

  if (/^<![A-Z]/.test(input)) {
    return />/;
  }

  if (input.startsWith('<![CDATA[')) {
    return /\]\]>/;
  }

  const tag = /^<\/?[A-Za-z][A-Za-z0-9-]*(?=[ \t/>]|$)/.exec(input);

  if (tag && BLOCK_HTML_TAGS.has(tag[0].replace(/^<\/?/, '').toLowerCase())) {
    return /^$/;
  }

  if (!canInterrupt) {
    const html = readInlineHtml(input);

    if (html && !trimSpace(input.slice(html.length))) {
      return /^$/;
    }
  }

  return null;
}

/**
 * checks a fence-like line against its opening marker and run length
 * @param text physical candidate line
 * @param state recorded opening fence
 * @returns whether the complete line closes the active fence
 */
function isFenceCloser(text: string, state: FenceState): boolean {
  const closer = /^ {0,3}(?:`+|~+)[ \t]*$/.exec(text);

  if (!closer) {
    return false;
  }

  const run = closer[0].trim();

  return run.startsWith(state.marker) && run.length >= state.length;
}
