import type { ValidationErrorCode, ValidationIssue } from './types';

/** schema validation failure carrying every violation found */
export class ValidationError extends Error {
  /** stable machine-readable error category */
  public readonly code: ValidationErrorCode;

  /** violations in document order; empty for a malformed schema */
  public readonly issues: readonly ValidationIssue[];

  /**
   * creates a new ValidationError
   * @param code stable machine-readable error category
   * @param message summary of the failure
   * @param issues violations in document order
   */
  constructor(
    code: ValidationErrorCode,
    message: string,
    issues: readonly ValidationIssue[] = [],
  ) {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
    this.issues = issues;
  }
}
