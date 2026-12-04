import { fail, isRecord } from './record';

import type { SourcePosition } from '#types';

/**
 * validates end-exclusive source coordinates
 * @param value external source extent
 */
export function checkRange(value: unknown): void {
  if (!isRecord(value)) {
    fail('Range must have start and end.');
  }

  checkPoint(value.start);
  checkPoint(value.end);

  if (isBefore(value.end, value.start)) {
    fail('Range end must not precede start.');
  }

  for (const key of Object.keys(value)) {
    if (key !== 'start' && key !== 'end') {
      fail('Unknown range field.');
    }
  }
}

/**
 * checks one original-source coordinate
 * @param value external point
 */
function checkPoint(value: unknown): asserts value is SourcePosition {
  if (!isRecord(value)) {
    fail('Source point must be an object.');
  }

  if (!isPositiveInteger(value.line) || !isPositiveInteger(value.column)) {
    fail('Source lines and columns must be positive integers.');
  }

  if (
    value.offset !== undefined &&
    (!Number.isInteger(value.offset) || Number(value.offset) < 0)
  ) {
    fail('Source offsets must be nonnegative integers.');
  }

  for (const key of Object.keys(value)) {
    if (!['line', 'column', 'offset'].includes(key)) {
      fail('Unknown source coordinate field.');
    }
  }
}

/**
 * checks one-based source coordinates without coercion
 * @param value external coordinate
 * @returns whether the coordinate is a positive integer
 */
function isPositiveInteger(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * compares source endpoints in both coordinate systems
 * @param end end-exclusive point
 * @param start opening point
 * @returns whether the end precedes its start
 */
function isBefore(end: SourcePosition, start: SourcePosition): boolean {
  return (
    end.line < start.line ||
    (end.line === start.line && end.column < start.column) ||
    (end.offset !== undefined &&
      start.offset !== undefined &&
      end.offset < start.offset)
  );
}
