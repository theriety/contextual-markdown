import { ParseError } from '#parser/errors';

import type { ParseErrorCode } from '#parser/errors';

import type { SourcePosition } from '#types';

/** bounded mapping scan input */
export interface FindFlowMappingEndParams {
  source: string;
  startIndex: number;
  options?: FlowMappingScanOptions;
}

/** mapping scanner diagnostic context */
export interface FlowMappingScanOptions {
  context?: string;
  /** return null for an uncommitted ordinary-text probe */
  isProbe?: boolean;
  errorCode?: ParseErrorCode;
  position?: SourcePosition;
}

/** complete single-line mapping whose delimiter balance and UTF-8 size were checked */
export interface FlowMappingSpan {
  readonly source: string;
  readonly end: number;
}

interface MappingScanState {
  index: number;
  quote: string;
  isEscaped: boolean;
  stack: string[];
}

/** maximum encoded mapping size */
export const MAX_ANNOTATION_BYTES = 16_384;

/**
 * scans a recognized opening brace without interpreting quoted delimiters
 *
 * callers dispatch here only after recognizing `{` at startIndex. A successful
 * result supplies the checked source directly to semantic YAML parsing
 * @param params mapping source, opening boundary, and diagnostic policy
 * @returns the checked mapping and ending boundary, or null for an incomplete mapping
 */
export function findFlowMappingEnd(
  params: FindFlowMappingEndParams,
): FlowMappingSpan | null {
  const { source, startIndex, options } = params;
  const state: MappingScanState = {
    index: startIndex,
    quote: '',
    isEscaped: false,
    stack: [],
  };

  for (; state.index < source.length; state.index++) {
    const character = source.charAt(state.index);

    if (
      state.index - startIndex > MAX_ANNOTATION_BYTES ||
      /[\r\n]/.test(character)
    ) {
      return handleInvalidMapping(
        'Attribute mappings must be single-line and at most 16384 UTF-8 bytes.',
        options,
      );
    }

    if (state.quote) {
      advanceQuotedMapping(source, state);
      continue;
    }

    const end = advanceUnquotedMapping(params, state);

    if (end !== undefined) {
      return end;
    }
  }

  return null;
}

/**
 * resolves unquoted collection controls without consuming scalar contents
 * @param params source and diagnostic policy
 * @param state active collection state
 * @returns a completed boundary, failed probe, or undefined to keep scanning
 */
function advanceUnquotedMapping(
  params: FindFlowMappingEndParams,
  state: MappingScanState,
): FlowMappingSpan | null | undefined {
  const { source, options } = params;
  const character = source.charAt(state.index);

  if (isQuotedScalarStart(params, state.index)) {
    state.quote = character;

    return undefined;
  }

  if (character === '{' || character === '[') {
    state.stack.push(character);
  }

  if (character !== '}' && character !== ']') {
    return undefined;
  }

  if (state.stack.pop() !== (character === '}' ? '{' : '[')) {
    return handleInvalidMapping(
      'Mismatched attribute collection delimiter.',
      options,
    );
  }

  return state.stack.length === 0
    ? finishMapping(params, state.index + 1)
    : undefined;
}

/**
 * advances quote state while keeping escaped and doubled quotes literal
 * @param source original mapping source
 * @param state active scan state
 */
function advanceQuotedMapping(source: string, state: MappingScanState): void {
  const character = source[state.index];

  if (state.quote === '"' && character === '\\' && !state.isEscaped) {
    state.isEscaped = true;

    return;
  }

  if (character === state.quote && !state.isEscaped) {
    if (state.quote === "'" && source[state.index + 1] === "'") {
      state.index++;
    } else {
      state.quote = '';
    }
  }

  state.isEscaped = false;
}

/**
 * recognizes quotes only at scalar boundaries
 * @param params complete mapping source and start boundary
 * @param index current character offset
 * @returns whether the current character opens a quoted scalar
 */
function isQuotedScalarStart(
  params: FindFlowMappingEndParams,
  index: number,
): boolean {
  const { source, startIndex } = params;

  if (source[index] !== '"' && source[index] !== "'") {
    return false;
  }

  let previous = index - 1;

  while (previous >= startIndex && /[ \t]/.test(source.charAt(previous))) {
    previous--;
  }

  return /[{:,[\]]/.test(source.charAt(previous));
}

/**
 * enforces encoded size after the complete mapping is recognized
 * @param params mapping source and diagnostics
 * @param end ending boundary
 * @returns the valid ending boundary or a failed probe
 */
function finishMapping(
  params: FindFlowMappingEndParams,
  end: number,
): FlowMappingSpan | null {
  return new TextEncoder().encode(params.source.slice(params.startIndex, end))
    .length > MAX_ANNOTATION_BYTES
    ? handleInvalidMapping(
        'Attribute mapping exceeds 16384 UTF-8 bytes.',
        params.options,
      )
    : { source: params.source.slice(params.startIndex, end), end };
}

/**
 * distinguishes an uncommitted probe from committed malformed syntax
 * @param message actionable failure explanation
 * @param options diagnostic and probe policy
 * @returns null for a failed uncommitted probe
 */
function handleInvalidMapping(
  message: string,
  options?: FlowMappingScanOptions,
): null {
  if (options?.isProbe) {
    return null;
  }

  throw new ParseError('MDCX_ANNOTATION_INVALID', message, options?.position);
}
