import type { SourcePosition } from '#types';

/** stable machine-readable parse failure categories */
export type ParseErrorCode =
  | 'MDCX_AST_INVALID'
  | 'MDCX_NAMESPACE_INVALID'
  | 'MDCX_NAMESPACE_RESOLUTION_FAILED'
  | 'MDCX_RESOURCE_LIMIT'
  | 'MDCX_SYNTAX_INVALID'
  | 'MDCX_DUPLICATE_IDENTITY'
  | 'MDCX_ANNOTATION_INVALID'
  | 'MDCX_ANNOTATION_PROFILE_VIOLATION'
  | 'MDCX_CLOSING_MARKER_INVALID'
  | 'MDCX_CLOSING_MARKER_MISMATCH'
  | 'MDCX_INDENTATION_INVALID'
  | 'MDCX_RECOVERY_CONFIGURATION_INVALID';

/** parse failure with a stable code and optional source position */
export class ParseError extends Error {
  /** stable machine-readable error category */
  public readonly code: ParseErrorCode;

  /** source position where the error occurred */
  public readonly position?: SourcePosition;

  /**
   * creates a new ParseError
   * @param code stable machine-readable error category
   * @param message error message describing the parse failure
   * @param position optional source position where the error occurred
   */
  constructor(
    code: ParseErrorCode,
    message: string,
    position?: SourcePosition,
  ) {
    super(
      position
        ? `${message} (line ${position.line}, column ${position.column})`
        : message,
    );
    this.name = 'ParseError';
    this.code = code;
    this.position = position;
  }
}
