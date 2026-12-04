import { formatLineAnnotation } from './annotation';
import { StringifyError } from './errors';

import { writeInline } from './inline';

import type { MarkdownShape } from '#tree/validation';

import type { Align } from '#types/ast';

import type { WriterContext } from './types';

type MarkdownTable = Extract<MarkdownShape, { type: 'table' }>;

/** narrowest column that still fits a GFM delimiter cell such as `:-:` */
const MIN_COLUMN_WIDTH = 3;

/**
 * emits GFM rows and cells through their common structural axis
 * @param node validated GFM table
 * @param context output configuration
 * @returns table syntax including its first-row header separator
 */
export function stringifyTable(
  node: MarkdownTable,
  context: WriterContext,
): string {
  if (context.profile === 'commonmark') {
    throw new StringifyError('GFM tables require the mdcx profile.');
  }

  // rectangular rows share a width; deriving it across rows avoids assuming a
  // nonempty tuple in the public mdast-compatible array type.
  const count = node.children.reduce(
    (width, row) => Math.max(width, row.children.length),
    0,
  );

  if (
    count === 0 ||
    node.children.some((row) => row.children.length !== count)
  ) {
    throw new StringifyError(
      'GFM tables require a nonempty rectangular header and body.',
    );
  }

  if (node.align && node.align.length !== count) {
    throw new StringifyError(
      'Table alignment must specify one entry per column.',
    );
  }

  const contents = node.children.map((row) =>
    row.children.map((cell) => {
      const content = writeInline(cell.children, {
        ...context,
        isInTable: true,
      });

      if (content.includes('\n')) {
        throw new StringifyError('Table cell output must be single-line.');
      }

      return formatLineAnnotation(cell, content, context);
    }),
  );
  // every row was checked to hold exactly `count` cells, so each column index
  // addresses an emitted cell and its computed width
  const widths = Array.from({ length: count }, (_, index) =>
    Math.max(...contents.map((row) => row[index]!.length), MIN_COLUMN_WIDTH),
  );
  const rows = contents.map((row, rowIndex) =>
    formatLineAnnotation(
      node.children[rowIndex]!,
      `| ${row.map((cell, index) => cell.padEnd(widths[index]!)).join(' | ')} |`,
      context,
    ),
  );
  const separator = `| ${Array.from({ length: count }, (_, index) =>
    formatSeparatorCell(node.align?.[index]),
  ).join(' | ')} |`;

  return [rows[0], separator, ...rows.slice(1)].join('\n');
}

/**
 * spells one GFM delimiter cell for a column alignment
 * @param align declared column alignment, absent or null when unaligned
 * @returns delimiter cell source
 */
function formatSeparatorCell(align: Align | undefined): string {
  return align === 'center'
    ? ':---:'
    : align === 'left'
      ? ':---'
      : align === 'right'
        ? '---:'
        : '---';
}
