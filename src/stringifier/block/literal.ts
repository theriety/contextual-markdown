import { readHtmlStart } from '#lexer/block/opaque';

import { trimSpace } from '#lexer/whitespace';

import { findDelimiter } from '../delimiter';
import { StringifyError } from '../errors';

import { escapeText } from '../text';

import type { MarkdownShape } from '#tree/validation';

import type { WriterContext } from '../types';

const MINIMUM_FENCE_LENGTH = 3;

/**
 * preserves literal fenced-code content and information fields
 * @param node validated native code shape
 * @returns collision-safe fenced code
 */
export function writeCodeBlock(
  node: Extract<MarkdownShape, { type: 'code' }>,
): string {
  if (
    /[\s\0]/.test(node.lang ?? '') ||
    /[\r\n\0]/.test(node.meta ?? '') ||
    /[\r\0]/.test(node.value)
  ) {
    throw new StringifyError(
      'Code language, information, and literal line endings cannot be represented by a fenced block.',
    );
  }

  if (node.lang === '' || node.meta === '') {
    throw new StringifyError(
      'Empty code language or metadata differs from absent information and cannot be represented.',
    );
  }

  const marker = [node.lang, node.meta].some((value) => value?.includes('`'))
    ? '~'
    : '`';
  const fence = findDelimiter(node.value, marker, MINIMUM_FENCE_LENGTH);
  const info = [node.lang, node.meta]
    .filter((value) => typeof value === 'string')
    .map((value) => escapeText(value))
    .join(' ');

  return [
    `${fence}${info}`,
    ...(node.value === '' ? [] : [node.value]),
    fence,
  ].join('\n');
}

/**
 * emits the approved whole-line dollar math grammar
 * @param node validated display-math shape
 * @param context active output profile
 * @returns display-math source
 */
export function writeMathBlock(
  node: Extract<MarkdownShape, { type: 'math' }>,
  context: WriterContext,
): string {
  if (context.profile === 'commonmark') {
    throw new StringifyError('Display math requires the mdcx profile.');
  }

  if (
    typeof node.meta === 'string' ||
    /[\r\n\0]/.test(node.value) ||
    node.value.includes('$$')
  ) {
    throw new StringifyError(
      'Display math contains unsupported metadata or a colliding delimiter.',
    );
  }

  return `$$${node.value}$$`;
}

/**
 * preserves exactly one HTML block using the native scanner's termination rule
 * @param value raw HTML block source
 * @returns representable block HTML
 */
export function writeHtmlBlock(value: string): string {
  const lines = value.split('\n');
  const closer = readHtmlStart(value.split('\n', 1).join(''), false);

  if (!closer || /[\r\0]/.test(value)) {
    throw new StringifyError(
      'Block HTML must be source-valid HTML with LF line endings.',
    );
  }

  const terminal = lines.findIndex((line) =>
    closer.source === '^$' ? !trimSpace(line) : closer.test(line),
  );

  if (
    terminal !== -1 &&
    (closer.source === '^$' || terminal !== lines.length - 1)
  ) {
    throw new StringifyError(
      'Block HTML must contain exactly one literal block without trailing source outside its boundary.',
    );
  }

  return value;
}
