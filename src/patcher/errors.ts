import { StringifyError } from '#stringifier/errors';

/** stable machine-readable patch failure categories */
export type PatchErrorCode =
  /** a `select` match no longer names the node it matched */
  | 'stale'
  /** two edits touch overlapping source */
  | 'overlap'
  /** a target query or searched text matches nothing */
  | 'no-match'
  /** a target or edit names more than one place where it needs one */
  | 'ambiguous'
  /** the edit cannot be written in place without rewriting other source */
  | 'unsupported'
  /** the patched source does not parse back to the requested edits */
  | 'invalid-result';

/** a patch refused before any source is returned */
export class PatchError extends Error {
  /** stable machine-readable failure category */
  public readonly code: PatchErrorCode;

  /** position of the failing edit within the batch, when one edit is at fault */
  public readonly edit?: number;

  /**
   * creates a new PatchError
   * @param code stable machine-readable failure category
   * @param message description of the failure
   * @param edit position of the failing edit within the batch
   */
  constructor(code: PatchErrorCode, message: string, edit?: number) {
    super(message);
    this.name = 'PatchError';
    this.code = code;

    if (edit !== undefined) {
      this.edit = edit;
    }
  }
}

/**
 * runs the planning of one edit, attributing any patch failure to it
 * @param edit position of the edit within the batch
 * @param plan planning step
 * @returns the planning result
 * @throws {PatchError} the planning failure with the edit position attached, or `unsupported` when its content cannot be written
 */
export function attribute<T>(edit: number, plan: () => T): T {
  try {
    return plan();
  } catch (error) {
    if (error instanceof StringifyError) {
      throw new PatchError('unsupported', error.message, edit);
    }

    if (error instanceof PatchError && error.edit === undefined) {
      throw new PatchError(error.code, error.message, edit);
    }

    throw error;
  }
}
